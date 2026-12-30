// ticket/watch: a ticket is read when a terminal of its run starts, ends or stops working. Once a
// second the window compares Herdr's terminals with those it last saw: local data, no request.
// While Herdr does not report a machine as ready, what was seen of it stays as it is; what the
// first looks at a machine find is only remembered: Herdr (0.1.21) calls a machine ready some 20 to
// 40 ms before it lists the terminals that live there. Its terminals may go a moment before it turns:
// a run that went is remembered a few looks longer, and counts as live again if the machine turns.
// The server may close or open the run a moment after the terminal: when its answer contradicts
// the terminal, the ticket is read again 3 s and 10 s after the event, then never.
// The same tick has every view redraw once a minute: the ages on screen come from the clock.
import { machines, terminals } from "herdr";
import { machineIn } from "../core/herdr.js";
import { signal } from "../core/signal.js";
import { activeRun } from "./rules.js";
import { getStore, loadExpired, readPending, requestTicket } from "./store.js";

/** When the ticket is read again after an event the server contradicts, in ms. */
const AGAIN = [3000, 10_000];
/** How many more looks, one per second, a run whose terminal went is remembered. */
const GONE_LOOKS = 5;
/** In how many looks at a machine that is ready for the first time its terminals are only
 *  remembered; a run that really starts in these seconds is not read. */
const FIRST_LOOKS = 5;
/** How often the views redraw while nothing changes, in ms: no age shown is in finer steps. */
const AGES_MS = 60_000;

/** @typedef {{ ticket: string, status: string | null, gone: number }} Run a run terminal: its label,
 *  its status, for how many looks it has been gone (0: live) */
/** @typedef {Map<string, Run>} Runs address -> run */
/** @typedef {Map<string | null, { looks: number, runs: Runs }>} Seen machine (null: this computer) ->
 *  how often it was looked at while ready, and its runs */
/** @typedef {{ ticket: string, kind: "started" | "ended" | "stopped" }} Event */

/** The live run terminals by machine. @param {any[]} list @returns {Map<string | null, Runs>} */
function runsOf(list) {
  /** @type {Map<string | null, Runs>} */
  const found = new Map();
  for (const t of list) {
    const ticket = t?.labels?.["bakers.ticket"];
    if (t?.state !== "live" || !ticket) continue;
    const address = String(t.address);
    const machine = machineIn(address);
    const runs = found.get(machine) ?? new Map();
    found.set(machine, runs.set(address, { ticket, status: t.status ?? null, gone: 0 }));
  }
  return found;
}

/**
 * What happened to the run terminals since the last look. Starts come last: of several events of
 * one ticket, the last one says what to expect of the server.
 * @param {Seen | null} seen the last look, null at the first @param {any[]} terminals
 * @param {any[]} machines
 * @returns {{ seen: Seen, events: Event[] }}
 */
export function observe(seen, terminals, machines) {
  const found = runsOf(terminals);
  const local = machines.find((m) => m.name === null);
  const ready = machines.filter((m) => m.layout === "ready").map((m) => m.name);
  if (!local) ready.push(null);
  /** @type {Seen} */
  const next = new Map(seen ?? []);
  /** @type {Record<Event["kind"], Event[]>} */
  const events = { stopped: [], ended: [], started: [] };
  const add = (/** @type {Event["kind"]} */ kind, /** @type {Run} */ run) =>
    events[kind].push({ ticket: run.ticket, kind });
  // Runs that went just before their machine turned went with it: they count as live again.
  for (const [machine, { looks, runs }] of next)
    if (!ready.includes(machine)) {
      const live = new Map([...runs].map(([address, run]) => [address, { ...run, gone: 0 }]));
      next.set(machine, { looks, runs: live });
    }
  for (const machine of ready) {
    const { looks, runs: before } = seen?.get(machine) ?? { looks: 0, runs: new Map() };
    const now = found.get(machine) ?? new Map();
    next.set(machine, { looks: looks + 1, runs: now });
    for (const [address, run] of now) {
      const was = before.get(address);
      if (!was || was.gone || was.ticket !== run.ticket) {
        if (looks >= FIRST_LOOKS) add("started", run);
      } else if (was.status === "working" && run.status !== "working") add("stopped", run);
    }
    for (const [address, run] of before) {
      if (!run.gone && now.get(address)?.ticket !== run.ticket) add("ended", run);
      if (!now.has(address) && run.gone < GONE_LOOKS)
        now.set(address, { ...run, gone: run.gone + 1 });
    }
  }
  return { seen: next, events: [...events.stopped, ...events.ended, ...events.started] };
}

/** @type {Seen | null} */
let seen = null;
/** @type {(Event & { due: number[] })[]} the starts and ends whose tickets may be read again, one per ticket */
let checks = [];
/** @type {number | null} when the views were last told that time went by */
let aged = null;

export function _resetForTests() {
  seen = null;
  checks = [];
  aged = null;
}

/** Whether the event tells what to expect of the server: not a stop, nor an end while a terminal of
 *  the ticket is live, also one of a machine that is away. @param {Event} event */
function expects({ ticket, kind }) {
  if (kind !== "ended") return kind === "started";
  const { keyOf } = getStore();
  const runs = [...(seen?.values() ?? [])].flatMap((machine) => [...machine.runs.values()]);
  return !runs.some((r) => !r.gone && keyOf(r.ticket) === keyOf(ticket));
}

/** Whether the server's last answer does not fit the event; a failed read answered nothing.
 *  @param {Event} event */
function contradicted({ ticket, kind }) {
  const s = getStore();
  if (s.failureOf(ticket)) return true;
  const row = s.byId(ticket);
  const active = Boolean(row ? row.run : activeRun(s.cached(ticket)?.runs));
  return active !== (kind === "started");
}

/** Asks for the tickets due to be read again. A read still open may have begun before the server
 *  closed or opened the run: the next moment judges its answer, and the last one, with none after
 *  it, has one more read follow. @param {number} now */
function readAgain(now) {
  checks = checks.filter((check) => {
    const later = check.due.filter((at) => at > now);
    if (later.length === check.due.length) return true;
    check.due = later;
    const open = readPending(check.ticket);
    if (!expects(check) || (!open && !contradicted(check))) return false;
    if (!open || !later.length) requestTicket(check.ticket);
    return later.length > 0;
  });
}

/** Has the views redraw their ages once a minute; nothing is read. @param {number} now */
function age(now) {
  aged ??= now;
  if (now - aged < AGES_MS) return;
  aged = now;
  signal();
}

/** The window task: ends what outlived its deadline, moves the ages, then looks at the runs'
 *  terminals. */
export function watchTask() {
  return {
    every: 1000,
    async run(now = Date.now()) {
      loadExpired();
      age(now);
      const look = observe(seen, terminals(), machines());
      seen = look.seen;
      const { keyOf } = getStore();
      const newest = new Map(look.events.map((e) => [keyOf(e.ticket), e]));
      for (const [key, event] of newest) {
        requestTicket(event.ticket);
        if (!expects(event)) continue;
        checks = checks.filter((c) => keyOf(c.ticket) !== key);
        checks.push({ ...event, due: AGAIN.map((ms) => now + ms) });
      }
      readAgain(now);
    },
  };
}
