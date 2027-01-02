// run/model: a run of an agent, for a ticket or a thread, and which of several is going on. Plain
// objects, typed with JSDoc; no calls, no drawing.
import { toMs } from "../core/format.js";

/**
 * @typedef {{ uuid: string, state: string, agent: string | null, number: number | null, step: string | null,
 *   started_at: string | null, ended_at: string | null, closed: boolean | null,
 *   owner: string | null, executor: string | null, folder: string | null, runtime: string | null,
 *   runner: string | null, machine: string | null, error_bytes: number | null }} Run
 *   number: the one Herdr shows of a live run (bakers.run);
 *   step: the ticket's state it began in
 *   closed: whether its runner is done with it; null when the server does not tell
 *   owner: the uuid of its runner's owner; null when not read or not readable
 *   executor: the plugin that holds its terminal; null when unknown, and in the lists of tickets, which do
 *   not read it
 *   folder: its worktree, kept after it ended; runtime: where its agent worked; runner and machine: their
 *   uuids. The lists of tickets read of these only the runner; a thread's run is read with its number,
 *   state, executor, runtime, folder and whether it is closed
 *   error_bytes: the size of its error log, whose text the server gives apart (repository.js); 0 without
 *   one, null when it was not read: only a ticket's own read has it
 */

/** @param {any} r a bb_run @returns {Run} */
export const toRun = (r) => ({
  uuid: r.id,
  state: r.state,
  agent: r.agent ?? r.harness ?? null,
  number: r.drupal_internal__id ?? null,
  step: r.state_at_start ?? null,
  started_at: r.started_at ?? null,
  ended_at: r.closed_date ?? null,
  closed: r.closed ?? null,
  owner: r.conductor_id?.owner_user_id?.id ?? null,
  executor: r.executor ?? null,
  folder: r.worktree_path || null,
  runtime: r.runtime ?? null,
  runner: r.conductor_id?.id ?? null,
  machine: r.conductor_id?.machine?.id ?? null,
  error_bytes: r.error_log_bytes === undefined ? null : Number(r.error_log_bytes),
});

/** The states of a run that is active. The server's `closed` does not tell: it is false on expired runs too. */
export const ACTIVE_RUN_STATES = ["claimed", "running"];

/** Whether a run is going on; an expired one has ended. @param {any} run */
export const isActiveRun = (run) => ACTIVE_RUN_STATES.includes(run?.state);

/** The run that is going on, if any: the newest active one, so every read order agrees. @param {any[]} runs */
export const activeRun = (runs) =>
  (runs ?? [])
    .filter(isActiveRun)
    .reduce(
      (best, r) => (best && (toMs(r.started_at) ?? 0) <= (toMs(best.started_at) ?? 0) ? best : r),
      null,
    );

/** The runs by their start, the newest first. @param {any[] | undefined} runs @returns {any[]} */
export const newestFirst = (runs) =>
  [...(runs ?? [])].sort((a, b) => (toMs(b.started_at) ?? 0) - (toMs(a.started_at) ?? 0));

/** The state of a run that did not do what it was for. */
export const FAILED = "failed";

/** Whether the server is asked for a run's error log: it has one, or it does not tell and the run failed.
 *  @param {{ state: string, error_bytes: number | null }} run */
export const mayHaveLog = (run) =>
  run.error_bytes === null ? run.state === FAILED : run.error_bytes > 0;
