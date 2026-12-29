// thread/operations/thread: opening a thread's terminal in the modal, and starting a thread.
import { notify } from "herdr";
import { classify } from "../../core/errors.js";
import { openTerminal } from "../../core/router.js";
import { start } from "../commands.js";
import { whyNotOpen } from "../rules.js";
import { requestThreads, threadOf } from "../store.js";
import { threadTerminal } from "../terminal.js";

/** Shows the thread's live terminal. Checked again here: since the row was drawn the thread may
 *  have ended; then nothing opens and the list is read again. @param {string} uuid */
export function openThread(uuid) {
  const thread = threadOf(uuid);
  const terminal = threadTerminal(uuid);
  if (!thread || !terminal || whyNotOpen(thread)) return requestThreads();
  openTerminal("thread.bar", { thread: uuid }, terminal.address);
}

/** The threads whose start is under way: a second press sends nothing. @type {Set<string>} */
const starting = new Set();

/** @param {string} uuid */
export async function startThread(uuid) {
  if (starting.has(uuid)) return;
  starting.add(uuid);
  try {
    await start(uuid);
  } catch (e) {
    notify({
      title: "Thread not started",
      body: classify(e)?.message ?? String(e),
      level: "error",
    });
  } finally {
    starting.delete(uuid);
    requestThreads();
  }
}
