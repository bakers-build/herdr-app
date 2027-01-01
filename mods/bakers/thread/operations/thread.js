// thread/operations/thread: opening a thread's terminal in the modal, and starting a thread.
import { classify } from "../../core/errors.js";
import { signal } from "../../core/signal.js";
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
/** Why a thread's last start was refused. @type {Map<string, string>} */
const refused = new Map();

export function _resetForTests() {
  starting.clear();
  refused.clear();
}

/** @param {string} uuid */
export const isStartingThread = (uuid) => starting.has(uuid);

/** Why the thread's last start was refused; null when it was not. @param {string} uuid */
export const whyNotStarted = (uuid) => refused.get(uuid) ?? null;

/** @param {string} uuid */
export async function startThread(uuid) {
  if (starting.has(uuid)) return;
  starting.add(uuid);
  refused.delete(uuid);
  signal();
  try {
    await start(uuid);
  } catch (e) {
    refused.set(uuid, classify(e)?.message ?? String(e));
  } finally {
    starting.delete(uuid);
    signal();
    requestThreads();
  }
}
