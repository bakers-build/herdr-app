// ticket/watch: a ticket is read when a terminal of its run starts, ends or stops working. Once a
// second the window compares Herdr's terminals with those it last saw: local data, no request.
// While Herdr does not report a machine as ready, what was seen of it stays as it is; what the
// first look at a machine finds is only remembered. The server may close or open the run a moment
// after the terminal: when its answer contradicts the terminal, the ticket is read again 3 s and
// 10 s after the event, then never.
import { machines, terminals } from "herdr";
import { activeRun } from "./rules.js";
import { getStore, loadExpired, readPending, requestTicket } from "./store.js";

/** When the ticket is read again after an event the server contradicts, in ms. */
const AGAIN = [3000, 10_000];

/** @typedef {{ ticket: string, status: string | null }} Run a run terminal: its label, its status */
/** @typedef {Map<string | null, Map<string, Run>>} Seen machine (null: this computer) -> address -> run */
/** @typedef {{ ticket: string, kind: "started" | "ended" | "stopped" }} Event */

/** The machine in an address, null for this computer. @param {string} address */
const machineIn = (address) => (address.includes("/") ? address.split("/")[0] : null);

/** The live run terminals by machine. @param {any[]} list @returns {Seen} */
function runsOf(list) {
  /** @type {Seen} */
  const found = new Map();
  for (const t of list) {
    const ticket = t?.labels?.["bakers.ticket"];
    if (t?.state !== "live" || !ticket) continue;
    const address = String(t.address);
    const machine = machineIn(address);
    const runs = found.get(machine) ?? new Map();
    found.set(machine, runs.set(address, { ticket, status: t.status ?? null }));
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
  for (const machine of ready) {
    const before = seen?.get(machine);
    const now = found.get(machine) ?? new Map();
    next.set(machine, now);
    if (!before) continue;
    for (const [address, run] of before) {
      const same = now.get(address);
      if (same?.ticket !== run.ticket) add("ended", run);
      else if (run.status === "working" && same.status !== "working") add("stopped", run);
    }
    for (const [address, run] of now)
      if (before.get(address)?.ticket !== run.ticket) add("started", run);
  }
  return { seen: next, events: [...events.stopped, ...events.ended, ...events.started] };
}

/** @type {Seen | null} */
let seen = null;
/** @type {(Event & { due: number[] })[]} the starts and ends whose tickets may be read again, one per ticket */
let checks = [];

export function _resetForTests() {
  seen = null;
  checks = [];
}

/** Whether the server's last answer does not fit the event; a failed read answered nothing.
 *  @param {Event} event */
function contradicted({ ticket, kind }) {
  const s = getStore();
  const key = s.keyOf(ticket);
  const live = [...(seen?.values() ?? [])].some((runs) =>
    [...runs.values()].some((r) => s.keyOf(r.ticket) === key),
  );
  if (kind === "ended" && live) return false;
  if (s.failureOf(ticket)) return true;
  const row = s.byId(ticket);
  const active = Boolean(row ? row.run : activeRun(s.cached(ticket)?.runs));
  return active !== (kind === "started");
}

/** Asks for the tickets due to be read again. A read still open then is the one that counts: no
 *  other is asked for. @param {number} now */
function readAgain(now) {
  checks = checks.filter((check) => {
    const later = check.due.filter((at) => at > now);
    if (later.length === check.due.length) return true;
    check.due = later;
    if (!readPending(check.ticket)) {
      if (!contradicted(check)) return false;
      requestTicket(check.ticket);
    }
    return later.length > 0;
  });
}

/** The window task: ends what outlived its deadline, then looks at the runs' terminals. */
export function watchTask() {
  return {
    every: 1000,
    async run(now = Date.now()) {
      loadExpired();
      const look = observe(seen, terminals(), machines());
      seen = look.seen;
      const { keyOf } = getStore();
      const newest = new Map(look.events.map((e) => [keyOf(e.ticket), e]));
      checks = checks.filter((c) => !newest.has(keyOf(c.ticket)));
      for (const event of newest.values()) {
        if (event.kind !== "stopped") checks.push({ ...event, due: AGAIN.map((ms) => now + ms) });
        requestTicket(event.ticket);
      }
      readAgain(now);
    },
  };
}
