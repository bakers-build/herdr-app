// thread/model: a thread, an agent conversation in a project, as the mod uses it.
import { ownerOf } from "../machine/model.js";

/**
 * @typedef {{ uuid: string, state: string, executor: string | null, runtime: string | null,
 *   closed: boolean | null }} ThreadRun
 *   executor: the plugin that holds its terminal; runtime: where the agent works; closed: whether its
 *   runner is done with it; null: unknown
 * @typedef {{ path: string, reason: string } | null | "unknown"} Kept
 *   the worktree a runner kept, and why; "unknown": the server does not say
 * @typedef {{ uuid: string, title: string, state: "new" | "waiting" | "running" | "ended",
 *   created: string, runner: string | null, runnerLabel: string | null,
 *   owner: import("../machine/model.js").Owner | null, run: ThreadRun | null, kept: Kept }} Thread
 *   runner: null once it was deleted; owner: the runner's owner, the only one who may change the
 *   thread, without a runner the thread's own; run: its newest run
 */

/** @param {any} [placed] the newest run that had a worktree @returns {Kept} */
function keptOf(placed) {
  if (!placed) return null;
  if (placed.worktree_kept === undefined) return "unknown";
  return placed.worktree_kept ? { path: placed.worktree_path, reason: placed.worktree_kept } : null;
}

/** @param {any} t a normalized bb_thread, its owner, its runner and the runner's owner included
 *  @param {any} [run] its newest bb_run @param {any} [placed] its newest one with a worktree
 *  @returns {Thread} */
export function toThread(t, run, placed) {
  const runner = t.conductor_id;
  return {
    uuid: t.id,
    title: t.title ?? "",
    state: t.state,
    created: String(t.created ?? ""),
    runner: runner?.id ?? null,
    runnerLabel: runner?.label ?? runner?.conductor_name ?? null,
    owner: ownerOf(runner ? runner.owner_user_id : t.owner_user_id),
    run: run
      ? {
          uuid: run.id,
          state: run.state,
          executor: run.executor ?? null,
          runtime: run.runtime ?? null,
          closed: run.closed ?? null,
        }
      : null,
    kept: keptOf(placed),
  };
}

/** Why an ended thread stopped without anyone resolving it; null when it did not.
 *  @param {Thread} t @returns {string | null} */
export function whyStopped({ state, runner, run }) {
  if (state !== "ended" || run?.state === "failed") return null;
  if (run?.state === "expired") return "Its runner did not start it in time";
  // nobody closes the run of a deleted runner
  return runner === null && !run?.closed ? "Its runner was deleted" : null;
}

/** What an ended thread came to, by its newest run; null: it has not ended.
 *  @param {Thread} t @returns {"resolved" | "failed" | "stopped" | null} */
export function outcomeOf(t) {
  if (t.state !== "ended") return null;
  if (t.run?.state === "failed") return "failed";
  return whyStopped(t) ? "stopped" : "resolved";
}

/** The newest first. @param {Thread} a @param {Thread} b */
export const byAge = (a, b) => (a.created === b.created ? 0 : a.created < b.created ? 1 : -1);

/** The threads as held: the ended ones last, the newest first in both. @param {Thread[]} threads */
export const inOrder = (threads) =>
  [...threads].sort(
    (a, b) => Number(a.state === "ended") - Number(b.state === "ended") || byAge(a, b),
  );
