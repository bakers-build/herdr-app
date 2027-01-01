// thread/commands: every write to a thread, for the runner's owner only (the server refuses
// anyone else), and one read: why a thread failed is told by a bakers tool alone, since the run's
// log is closed to other readers, and only this file calls tools.
import { BakersError, call } from "../core/cli.js";

/**
 * Creates a thread; it starts with start(). Only what was chosen is sent, so bakers' defaults
 * apply to the rest.
 * @param {{ runner: string, title: string, labels: string[], worktree: boolean }} o
 * @returns {Promise<{ uuid: string, state: string }>}
 */
export const create = ({ runner, title, labels, worktree }) =>
  call("bakers_thread_create", {
    conductor: runner,
    title,
    ...(labels.length ? { labels } : {}),
    ...(worktree ? { worktree: true } : {}),
  });

/** @param {string} thread */
export const start = (thread) => call("bakers_thread_start", { thread });

/** Resolves it: its runner closes the terminal. @param {string} thread */
export const end = (thread) => call("bakers_thread_end", { thread });

/** A tool that came to bakers later: one without it is told so. @param {string} tool
 *  @param {string} thread @param {string} what it does, in a word */
async function newer(tool, thread, what) {
  try {
    return await call(tool, { thread });
  } catch (e) {
    if (!(e instanceof BakersError && e.unknownTool)) throw e;
    const message = `Your bakers CLI or server cannot ${what} threads yet. Update the bakers CLI first.`;
    throw new BakersError(tool, e.code, message, { unknownTool: true });
  }
}

/** Lets its runner go on with the conversation. bakers may end it again at once, which is no success.
 *  @param {string} thread */
export async function resume(thread) {
  const { state } = (await newer("bakers_thread_resume", thread, "reopen")) ?? {};
  if (state === "ended")
    throw new Error("bakers closed it again, since one of its labels was renamed or deleted");
}

/** Deletes it with its runs, for good. @param {string} thread @returns {Promise<void>} */
export const remove = (thread) => newer("bakers_thread_delete", thread, "delete");

/** Why the thread failed, null when bakers has no reason. @param {string} thread
 *  @returns {Promise<string | null>} */
export const reasonOf = async (thread) =>
  (await call("bakers_thread_read", { thread }))?.reason ?? null;
