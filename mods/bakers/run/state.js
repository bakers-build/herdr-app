// run/state: the live terminals of runs, since when their agents rest, and the status of a ticket's or a
// thread's runs out of both. The runner labels a run's terminal with its ticket or its thread and with the
// run's number. The window task (look) remembers the times and tells the views when a status may have
// changed: nothing in Herdr marks the end of the ten minutes.
import { agents, machines, terminals } from "herdr";
import { machineIn } from "../core/herdr.js";
import { signal } from "../core/signal.js";
import { activeRun, isActiveRun } from "./model.js";
import { rests, statusOf, strongest, waits } from "./status.js";

export { strongest };

/** @typedef {import("./model.js").Run} Run */
/** @typedef {import("./status.js").Status} Status */

const TICKET = "bakers.ticket";
const THREAD = "bakers.thread";
const NUMBER = "bakers.run";

/** In how many looks a terminal may be missing before its time is forgotten: one of a machine that drops
 *  may go a moment before Herdr calls the machine unavailable, and come a moment after it is ready. */
const GONE_LOOKS = 10;

/** What a terminal's agent does and since when, by the terminal's address. `rest` is one word for idle and
 *  done; stamp: herdr-core's own time when it was last seen; gone: for how many looks it has been missing.
 *  @type {Map<string, { rest: string | null, since: number, stamp: number | null, gone: number }>} */
let memory = new Map();
/** What the last look saw. */
let seen = "[]";

export function _resetForTests() {
  memory = new Map();
  seen = "[]";
}

/** @param {any} terminal */
const restOf = (terminal) => (rests(terminal.status) ? "rest" : (terminal.status ?? null));

/** What Herdr tells of it: agents() lists only terminals with a pane. @param {any} terminal
 *  @returns {number | null} */
const toldOf = (terminal) => agents().find((a) => a.address === terminal.address)?.since ?? null;

/** Since when a terminal's agent does what it does, in ms; null when nobody knows. @param {any} terminal
 *  @returns {number | null} */
function sinceOf(terminal) {
  const told = toldOf(terminal);
  if (told !== null) return told;
  const known = memory.get(terminal.address);
  return known && known.rest === restOf(terminal) ? known.since : null;
}

/** The live terminals whose label has one of the names. @param {string} label
 *  @param {(string | undefined)[]} names @returns {any[]} */
export const liveTerminals = (label, names) =>
  terminals().filter((t) => {
    const name = t?.labels?.[label];
    return t?.state === "live" && Boolean(name) && names.includes(name);
  });

/** The terminal to show of several: one whose agent asks for something, else the first.
 *  @param {any[]} its @returns {any} */
export const firstOf = (its) => its.find((t) => t.status === "blocked") ?? its[0];

/** The live terminal of one run among those of its ticket or thread: that of its number; without a number on
 *  either side the only one there is. @param {{ number: number | null }} run @param {any[]} its
 *  @returns {any} the terminal, or undefined */
export function terminalOfRun({ number }, its) {
  const own = its.find((t) => number != null && String(t.labels?.[NUMBER]) === String(number));
  if (own || its.length !== 1) return own;
  return number == null || its[0].labels?.[NUMBER] == null ? its[0] : undefined;
}

/** The active run a terminal belongs to: that of its number. Without one, or while the number of a run is not
 *  known, the newest; null for one an earlier run left. @param {Run[]} active @param {any} terminal
 *  @returns {Run | null} */
function runOf(active, terminal) {
  const number = terminal.labels?.[NUMBER];
  const its = active.find((r) => r.number != null && String(r.number) === String(number));
  if (its) return its;
  return number == null || active.some((r) => r.number == null) ? activeRun(active) : null;
}

/**
 * The most urgent status of the runs of a ticket or a thread; null without an active run, unless a terminal
 * is blocked. @param {Run[]} runs @param {any[]} its their terminals (liveTerminals) @param {number} [now]
 * @returns {Status | null}
 */
export function statusOfRuns(runs, its, now = Date.now()) {
  const active = (runs ?? []).filter(isActiveRun);
  const pairs = its.map((terminal) => ({ terminal, run: runOf(active, terminal) }));
  const without = active.filter((r) => !pairs.some(({ run }) => run === r));
  return strongest([
    ...pairs.map(({ terminal, run }) => {
      const { status = null, report } = terminal;
      return statusOf(run, { status, kind: report?.kind ?? null, since: sinceOf(terminal) }, now);
    }),
    ...without.map((run) => statusOf(run, null, now)),
  ]);
}

/** Remembers since when each terminal's agent does what it does. @param {any[]} live @param {number} now */
function remember(live, now) {
  const ready = machines()
    .filter((m) => m.layout === "ready")
    .map((m) => m.name);
  /** Whether its computer could tell of it, were it there. @param {string} address */
  const reached = (address) => {
    const machine = machineIn(address);
    return machine === null || ready.includes(machine);
  };
  const there = new Set(live.map((t) => t.address));
  for (const [address, entry] of memory) {
    if (there.has(address)) continue;
    // One of a machine that Herdr no longer lists stays for good: a few words each, until the window closes.
    entry.gone = reached(address) ? entry.gone + 1 : 0;
    if (entry.gone > GONE_LOOKS) memory.delete(address);
  }
  for (const t of live) {
    // herdr-core's time of the last change: Herdr (0.1.21) takes it over when it connects and then leaves
    // it as it is, so it tells something only when it is new.
    const stamp = t.status_ms ?? null;
    const news = stamp !== (memory.get(t.address)?.stamp ?? null) ? stamp : null;
    memory.set(t.address, {
      rest: restOf(t),
      since: toldOf(t) ?? news ?? sinceOf(t) ?? now,
      stamp,
      gone: 0,
    });
  }
}

/** One look at the terminals of runs, local data: tells the views once when one came or went, or when what
 *  its dot says changed. @param {number} [now] */
export function look(now = Date.now()) {
  const live = terminals().filter(
    (t) => t?.state === "live" && (t.labels?.[TICKET] || t.labels?.[THREAD]),
  );
  remember(live, now);
  const sees = JSON.stringify(
    live.map((t) => [
      t.address,
      [TICKET, THREAD, NUMBER].map((label) => t.labels[label]),
      restOf(t),
      t.report?.kind,
      rests(t.status) && waits(sinceOf(t), now),
    ]),
  );
  if (sees === seen) return;
  seen = sees;
  signal();
}
