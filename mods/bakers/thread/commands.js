// thread/commands: every write to a thread, for the runner's owner only (the server refuses
// anyone else), and one read: why a thread failed is told by a bakers tool alone, since the run's
// log is closed to other readers, and only this file calls tools.
import { call } from "../core/cli.js";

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

/** Ends it for good: its runner closes the terminal. @param {string} thread */
export const end = (thread) => call("bakers_thread_end", { thread });

/** Why the thread failed, null when bakers has no reason. @param {string} thread
 *  @returns {Promise<string | null>} */
export const reasonOf = async (thread) =>
  (await call("bakers_thread_read", { thread }))?.reason ?? null;
