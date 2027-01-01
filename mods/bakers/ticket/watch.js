// ticket/watch: a ticket is read when a terminal of its run starts, ends or stops working (core/watch.js),
// and with it what else changed: an agent may have written anything. Once a second, local data, no
// request. The server may close or open the run a moment after the terminal: when its answer contradicts
// the terminal, the ticket is read again 3 s and 10 s after the event, then never.
// The same tick has every view redraw once a minute: the ages on screen come from the clock.
import { machines, terminals } from "herdr";
import { signal } from "../core/signal.js";
import { written } from "../core/stale.js";
import { observe } from "../core/watch.js";
import { activeRun } from "../run/model.js";
import { getStore, loadExpired, readPending, requestTicket } from "./store.js";

/** When the ticket is read again after an event the server contradicts, in ms. */
const AGAIN = [3000, 10_000];
/** How often the views redraw while nothing changes, in ms: no age shown is in finer steps. */
const AGES_MS = 60_000;

/** @typedef {import("../core/watch.js").Event} Event an event's id is its ticket's */

/** @type {import("../core/watch.js").Seen | null} */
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
function expects({ id, kind }) {
  if (kind !== "ended") return kind === "started";
  const { keyOf } = getStore();
  const runs = [...(seen?.values() ?? [])].flatMap((machine) => [...machine.entries.values()]);
  return !runs.some((r) => !r.gone && keyOf(r.id) === keyOf(id));
}

/** Whether the server's last answer does not fit the event; a failed read answered nothing.
 *  @param {Event} event */
function contradicted({ id, kind }) {
  const s = getStore();
  if (s.failureOf(id)) return true;
  const row = s.byId(id);
  const active = Boolean(row ? row.run : activeRun(s.cached(id)?.runs));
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
    const open = readPending(check.id);
    if (!expects(check) || (!open && !contradicted(check))) return false;
    if (!open || !later.length) requestTicket(check.id);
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
      const look = observe(seen, terminals(), machines(), "bakers.ticket");
      seen = look.seen;
      const { keyOf } = getStore();
      const newest = new Map(look.events.map((e) => [keyOf(e.id), e]));
      for (const [key, event] of newest) {
        requestTicket(event.id);
        if (!expects(event)) continue;
        checks = checks.filter((c) => keyOf(c.id) !== key);
        checks.push({ ...event, due: AGAIN.map((ms) => now + ms) });
      }
      if (newest.size) written(); // what else it wrote, nobody tells here
      readAgain(now);
    },
  };
}
