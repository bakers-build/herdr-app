// thread/operations/thread: opening a thread's terminal in the modal, starting a thread and reopening one.
import { front } from "../../core/front.js";
import { openTerminal } from "../../core/router.js";
import { chosenTab, sideShows } from "../../core/side.js";
import { selectedProject } from "../../project/state.js";
import { resume, start } from "../commands.js";
import { whyNotOpen } from "../rules.js";
import { requestThreads, reveal, threadOf } from "../store.js";
import { threadTerminal } from "../terminal.js";
import { lookAfter } from "../watch.js";
import { moves } from "./moves.js";

/** Whether the tab Threads, the only place a thread is opened from, is on screen. */
function listShows() {
  const project = front() === "project" ? selectedProject() : null;
  return project !== null && sideShows("side") && chosenTab("project", project)?.id === "threads";
}

/** Shows the thread's live terminal; the list gets the keyboard back after it. Checked again here: since
 *  the row was drawn the thread may have ended; then nothing opens and the list is read again.
 *  @param {string} uuid */
export function openThread(uuid) {
  const thread = threadOf(uuid);
  const terminal = threadTerminal(uuid);
  if (!thread || !terminal || whyNotOpen(thread)) return requestThreads();
  openTerminal("thread.bar", { thread: uuid }, terminal.address, {
    by: "threads",
    shown: listShows,
  });
}

const starts = moves(start, "new");
const reopens = moves(resume, "ended");

export function _resetForTests() {
  starts.reset();
  reopens.reset();
}

export const isStartingThread = starts.underWay;
/** Why the thread's last start was refused; null when it was not. */
export const whyNotStarted = starts.refusal;
/** Starts a thread once, whoever asks; a refusal is noted for the list and thrown. */
export const beginThread = starts.begin;

/** The same for a button: the list and the middle say why it was refused.
 *  @param {string} uuid @param {string} [project] */
export const startThread = (uuid, project) => beginThread(uuid, project).catch(() => undefined);

export const isReopening = reopens.underWay;
/** Why the thread's last reopening was refused; null when it was not. */
export const whyNotReopened = reopens.refusal;

/** Reopens a resolved thread once, in sight from the press on; its row says why it was refused. What
 *  becomes of it only its runner knows, so the threads are read again for a while. @param {string} uuid */
export async function reopenThread(uuid) {
  if (isReopening(uuid)) return;
  reveal(uuid);
  try {
    await reopens.begin(uuid);
  } catch {
    return;
  }
  lookAfter(uuid, "reopened");
}
