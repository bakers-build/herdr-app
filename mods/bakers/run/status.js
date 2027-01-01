// run/status: the one status of a run, out of the run, its terminal and the clock; and which of several
// counts. Nothing is read here: run/state.js knows the terminals.
import { isActiveRun } from "./model.js";

/** An agent at rest for longer than this waits for somebody. */
export const WAITING_AFTER_MS = 600_000;

/** The names, the most urgent first. @type {Status["name"][]} */
const ORDER = ["blocked", "waiting", "unknown", "working", "starting", "idle"];

/**
 * @typedef {{ status: string | null, kind: string | null, since: number | null }} Seen a terminal as the
 *   status needs it: what its agent reports, what a blocked one asks for, since when (ms, null: unknown)
 * @typedef {{ name: "blocked" | "waiting" | "unknown" | "working" | "starting" | "idle",
 *   since: number | null, kind: string | null, seen: boolean }} Status seen: there is a terminal
 */

/** Whether an agent in this state rests: "done" is an "idle" nobody has looked at.
 *  @param {string | null | undefined} status */
export const rests = (status) => status === "idle" || status === "done";

/** Whether an agent that rests since then waits for somebody. @param {number | null} since null: unknown
 *  @param {number} now */
export const waits = (since, now) => since !== null && now - since > WAITING_AFTER_MS;

/** @param {import("./model.js").Run} run @param {Seen | null} seen @param {number} now
 *  @returns {Status["name"]} */
function nameOf(run, seen, now) {
  if (seen?.status === "working") return "working";
  if (rests(seen?.status)) return waits(seen?.since ?? null, now) ? "waiting" : "idle";
  // silence: a claimed run's agent is only coming up
  return run.state === "claimed" ? "starting" : "unknown";
}

/**
 * The status of a run; null without an active one. A blocked terminal counts also then: it may be live
 * before bakers shows the run.
 * @param {import("./model.js").Run | null} run @param {Seen | null} seen its terminal, null: none here
 * @param {number} now @returns {Status | null}
 */
export function statusOf(run, seen, now) {
  const blocked = seen?.status === "blocked";
  if (!blocked && !isActiveRun(run)) return null;
  return {
    name: blocked ? "blocked" : nameOf(/** @type {import("./model.js").Run} */ (run), seen, now),
    since: seen?.since ?? null,
    kind: seen?.kind ?? null,
    seen: seen !== null,
  };
}

/** The most urgent of several; of equal ones the first. @param {(Status | null)[]} statuses
 *  @returns {Status | null} */
export const strongest = (statuses) =>
  statuses.reduce(
    (best, s) => (s && (!best || ORDER.indexOf(s.name) < ORDER.indexOf(best.name)) ? s : best),
    null,
  );
