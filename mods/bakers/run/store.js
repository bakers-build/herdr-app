// run/store: the error logs of the open ticket's runs, each read when it is shown. They stay in this memory
// while the ticket is open: nothing of them goes to shared state, a file, a notice or an error's words.
import { signal } from "../core/signal.js";
import { cleaned, endOf } from "./log.js";
import { isActiveRun } from "./model.js";
import { errorLog } from "./repository.js";

/** After this long without an answer a read has failed, in ms: Herdr ends the requests of a copy that
 *  closes, and those never answer. */
const DEADLINE_MS = 30_000;

/** @typedef {"reading" | "text" | "none" | "denied" | "no-sign-in" | "failed"} Phase
 *   denied: the user may see the run but not its logs; no-sign-in: the CLI hands out no token */
/** @typedef {{ phase: Phase, text: string, end: import("./log.js").End, active: boolean,
 *   began: number | null }} Log
 *   end: what is drawn of the text; active: the run went on when it was read; began: when the read under
 *   way began, null without one: a text read before stays meanwhile, and when that read fails */

/** @type {string | null} the ticket whose logs these are */
let ticket = null;
/** @type {Map<string, Log>} by the run's uuid */
let logs = new Map();

export function _resetForTests() {
  ticket = null;
  logs = new Map();
}

/** Keeps the logs of this ticket's runs and no others. @param {string | null} id */
export function hold(id) {
  if (id === ticket) return;
  ticket = id;
  logs = new Map();
}

/** What is known of a run's error log; null before it was asked for. @param {string} uuid */
export const logOf = (uuid) => logs.get(uuid) ?? null;

/** Whether a log asked for before is read once more. @param {Log} log @param {{ state: string }} run
 *  @param {boolean} again */
function due(log, run, again) {
  if (log.began !== null) return false;
  if (!log.active && (log.phase === "text" || log.phase === "none")) return false; // it is final
  return again || (log.active && !isActiveRun(run));
}

/** What a failed read tells. @param {any} error @returns {Phase} */
const refusal = (error) => (error?.code === 403 ? "denied" : "failed");

/** What an answer tells. @param {string | null} raw @returns {Partial<Log>} */
function found(raw) {
  if (raw === null) return { phase: "no-sign-in" };
  const text = cleaned(raw);
  return text.trim() ? { phase: "text", text, end: endOf(text) } : { phase: "none" };
}

/**
 * Has a run's error log read, unless that is under way or known: an ended run's is read once, one that goes
 * on may add to its own until its end.
 * @param {{ uuid: string, state: string }} run @param {{ again?: boolean }} [o] again: a person asks for it
 */
export function readLog(run, { again = false } = {}) {
  const before = logs.get(run.uuid);
  if (before && !due(before, run, again)) return;
  const kept = before?.text && ["text", "failed"].includes(before.phase) ? before : null;
  /** @type {Log} */
  const own = {
    phase: kept ? "text" : "reading",
    text: kept?.text ?? "",
    end: kept?.end ?? { lines: [], cut: null },
    active: isActiveRun(run),
    began: Date.now(),
  };
  logs.set(run.uuid, own);
  /** @param {Partial<Log>} news */
  const land = (news) => {
    if (logs.get(run.uuid) !== own || own.began === null) return; // left or overdue meanwhile
    Object.assign(own, news, { began: null });
    signal();
  };
  errorLog(run.uuid)
    .then(found)
    .then(land, (error) => land({ phase: refusal(error) }));
}

/** Fails the reads without an answer by the deadline. @param {number} [now] */
export function expireLogs(now = Date.now()) {
  const overdue = [...logs.values()].filter(
    (log) => log.began !== null && now - log.began >= DEADLINE_MS,
  );
  for (const log of overdue) Object.assign(log, { phase: "failed", began: null });
  if (overdue.length) signal();
}
