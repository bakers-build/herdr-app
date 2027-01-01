// thread/main: a project's main thread, the conversation in the middle. It stays the one it is until it
// has ended, so an older thread that is reopened does not take its place: the window remembers it by
// project. Then the oldest of the user's own threads that have not ended follows. Its
// terminal stands in the layout's stack "thread-stack" (the area thread.main), over the view that
// tells why there is none (view/main.js).
import { setShared, shared } from "herdr";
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
/** Each project's conversation: { [project]: its uuid }. */
const REMEMBERED = "bakers.conversations";

/** @returns {Record<string, string>} */
const remembered = () => /** @type {any} */ (shared(REMEMBERED)) ?? {};

/** @param {string | null} project @returns {Thread | null} */
export function mainThread(project) {
  if (!project) return null;
  const going = threadsOf(project).filter((t) => t.state !== "ended" && isMine(t));
  const last = remembered()[project];
  return (
    going.find((t) => t.uuid === last) ??
    going.reduce(
      (/** @type {Thread | null} */ first, t) => (first && first.created <= t.created ? first : t),
      null,
    )
  );
}

/** Remembers the conversation of the project in front; the window's task does it, never a draw. Without
 *  one nothing is forgotten: its threads or the runners may not be read yet. */
export function rememberMain() {
  const project = selectedProject();
  const uuid = mainThread(project)?.uuid;
  if (!project || !uuid || remembered()[project] === uuid) return;
  setShared(REMEMBERED, { ...remembered(), [project]: uuid });
}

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
