// thread/operations/thread: opening a thread's terminal in the modal, and starting a thread.
import { classify } from "../../core/errors.js";
import { signal } from "../../core/signal.js";
import { openTerminal } from "../../core/router.js";
import { start } from "../commands.js";
import { whyNotOpen } from "../rules.js";
import { projectOfThread, requestThreads, threadOf } from "../store.js";
import { threadTerminal } from "../terminal.js";

/** Shows the thread's live terminal. Checked again here: since the row was drawn the thread may
 *  have ended; then nothing opens and the list is read again. @param {string} uuid */
export function openThread(uuid) {
  const thread = threadOf(uuid);
  const terminal = threadTerminal(uuid);
  if (!thread || !terminal || whyNotOpen(thread)) return requestThreads();
  openTerminal("thread.bar", { thread: uuid }, terminal.address);
}

/** A started thread the list still shows as new after this long can be started again. */
const LISTED_MS = 60_000;

/** The threads being started, until the list shows it: a second press sends nothing. The value: when the
 *  server took the start, null before. @type {Map<string, number | null>} */
const starting = new Map();
/** Why a thread's last start was refused. @type {Map<string, string>} */
const refused = new Map();

export function _resetForTests() {
  starting.clear();
  refused.clear();
}

/** @param {string} uuid */
export function isStartingThread(uuid) {
  const taken = starting.get(uuid);
  if (taken === undefined) return false;
  if (taken === null) return true;
  if ((threadOf(uuid)?.state ?? "new") === "new" && Date.now() - taken < LISTED_MS) return true;
  starting.delete(uuid);
  return false;
}

/** Why the thread's last start was refused; null when it was not. @param {string} uuid */
export const whyNotStarted = (uuid) => refused.get(uuid) ?? null;

/** Starts a thread once, whoever asks, and has its project's threads read again; a refusal is noted for the
 *  list and thrown. @param {string} uuid @param {string} [project] its project, while it is not listed */
export async function beginThread(uuid, project) {
  if (isStartingThread(uuid)) return;
  starting.set(uuid, null);
  refused.delete(uuid);
  signal();
  try {
    await start(uuid);
    starting.set(uuid, Date.now());
  } catch (e) {
    starting.delete(uuid);
    refused.set(uuid, classify(e)?.message ?? String(e));
    throw e;
  } finally {
    signal();
    requestThreads(project ?? projectOfThread(uuid) ?? undefined);
  }
}

/** The same for a button: the list and the middle say why it was refused.
 *  @param {string} uuid @param {string} [project] */
export const startThread = (uuid, project) => beginThread(uuid, project).catch(() => undefined);
