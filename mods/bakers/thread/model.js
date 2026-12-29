// thread/model: a thread, an agent conversation in a project, as the mod uses it.
import { ownerOf } from "../machine/model.js";

/**
 * @typedef {{ state: string, executor: string | null, runtime: string | null }} ThreadRun
 *   executor: the plugin that holds its terminal; runtime: where the agent works; null: unknown
 * @typedef {{ uuid: string, title: string, state: "new" | "waiting" | "running" | "ended",
 *   created: string, runner: string | null, runnerLabel: string | null,
 *   owner: import("../machine/model.js").Owner | null, run: ThreadRun | null }} Thread
 *   runner: null once it was deleted; owner: the runner's owner, the only one who may start or end
 *   the thread; run: its newest run
 */

/** @param {any} t a normalized bb_thread, its runner and the runner's owner included
 *  @param {any} [run] its newest bb_run @returns {Thread} */
export function toThread(t, run) {
  const runner = t.conductor_id;
  return {
    uuid: t.id,
    title: t.title ?? "",
    state: t.state,
    created: String(t.created ?? ""),
    runner: runner?.id ?? null,
    runnerLabel: runner?.label ?? runner?.conductor_name ?? null,
    owner: ownerOf(runner?.owner_user_id),
    run: run
      ? { state: run.state, executor: run.executor ?? null, runtime: run.runtime ?? null }
      : null,
  };
}

/** The threads as listed: the ended ones last, the newest first in both. @param {Thread[]} threads */
export const inOrder = (threads) =>
  [...threads].sort((a, b) => {
    const ended = Number(a.state === "ended") - Number(b.state === "ended");
    if (ended || a.created === b.created) return ended;
    return a.created < b.created ? 1 : -1;
  });
