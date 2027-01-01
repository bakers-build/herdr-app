// thread/main: a project's main thread, the conversation in the middle: of the
// user's own threads that have not ended the oldest, so when it ends the next one follows. Its
// terminal stands in the layout's stack "thread-stack" (the area thread.main), over the view that
// tells why there is none (view/main.js).
import { focusTerminal, isRefused } from "../core/areas.js";
import { chooseLeft, leftShows } from "../core/left.js";
import { selectedProject } from "../project/state.js";
import { isMine, whyNotOpen } from "./rules.js";
import { threadOf, threadsOf } from "./store.js";
import { threadTerminal } from "./terminal.js";

/** @typedef {import("./model.js").Thread} Thread */

// The layout ids, stored in layout files: never rename them.
const VIEW = "thread-main";
const TERMINAL = "thread-terminal";
const AREA = "thread.main";

/** @param {string | null} project @returns {Thread | null} */
export function mainThread(project) {
  if (!project) return null;
  return threadsOf(project)
    .filter((t) => t.state !== "ended" && isMine(t))
    .reduce(
      (/** @type {Thread | null} */ first, t) => (first && first.created <= t.created ? first : t),
      null,
    );
}

/** Whether a thread is the main one of the open project. @param {string} uuid */
export const isMain = (uuid) => mainThread(selectedProject())?.uuid === uuid;

/** The main thread's live terminal in the stack, or nothing. */
function kids() {
  const thread = mainThread(selectedProject());
  const terminal = thread && !whyNotOpen(thread) ? threadTerminal(thread.uuid) : null;
  return terminal ? [{ id: TERMINAL, terminal: terminal.address }] : [];
}
/** Whether Herdr refused to show the main thread's terminal. */
export const mainRefused = () => isRefused(AREA, kids());

/** Its place in the middle; without a live terminal only the view stands there. */
export const mainArea = () => ({
  label: "Main thread",
  stack: "thread-stack",
  parent: "project-body",
  fixed: [VIEW],
  want: () => {
    const live = kids();
    return {
      kids: live,
      active: live.length ? TERMINAL : VIEW,
      visible: leftShows("thread-stack"),
    };
  },
});

/** Gives the main thread's terminal in the middle the keyboard. @param {string} uuid */
export function focusMain(uuid) {
  const thread = threadOf(uuid);
  const terminal = threadTerminal(uuid);
  if (!thread || !terminal || whyNotOpen(thread)) return;
  chooseLeft("project", "conversation");
  focusTerminal(terminal.address);
}
