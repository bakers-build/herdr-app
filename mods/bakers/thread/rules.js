// thread/rules: on which runners one may start a thread here, whose a thread is, and why one
// cannot be opened. The app opens only terminals of the executor herdr-core.
import { classify } from "../core/errors.js";
import { onlyOwner, UNKNOWN_USER } from "../machine/model.js";
import { connectionTo, machineOf } from "../machine/state.js";
import { getRunners } from "../runner/store.js";
import { outcomeOf, whyStopped } from "./model.js";
import { reasonFor } from "./store.js";
import { threadTerminal } from "./terminal.js";

/** @typedef {import("./model.js").Thread} Thread */
/** @typedef {import("../runner/model.js").Runner} Runner */

const EXECUTOR = "herdr-core";
/** What a thread that shares the runner's checkout may do. */
export const ONLY_READS = "Without its own worktree a thread on the host only reads.";

/** The user's own runners of a project. @param {string} project @returns {Runner[]} */
function mine(project) {
  const { runners, me } = getRunners();
  return runners.filter((r) => me && r.owner?.uuid === me.uuid && r.project?.uuid === project);
}

/** The runners a new thread may go to: the user's own of the project whose executor is
 *  herdr-core, those online first. @param {string} project @returns {Runner[]} */
export const offeredRunners = (project) =>
  mine(project)
    .filter((r) => r.executor === EXECUTOR)
    .sort((a, b) => {
      if (a.online !== b.online) return a.online ? -1 : 1;
      const [x, y] = [a.label.toLowerCase(), b.label.toLowerCase()];
      return x < y ? -1 : x > y ? 1 : 0;
    });

/** Why no thread can be created in a project from here; null when one can.
 *  @param {string} project @returns {string | null} */
export function whyNoNew(project) {
  if (offeredRunners(project).length) return null;
  const { updated, error, me } = getRunners();
  const failure = classify(error);
  if (failure) return failure.message;
  if (updated === null) return "Loading the runners…";
  if (!me) return UNKNOWN_USER;
  const own = mine(project);
  if (own.length && own.every((r) => r.executor === null))
    return "bakers does not know the executor of your runner in this project yet";
  return `You have no runner in this project whose executor is ${EXECUTOR}`;
}

/** Whether the user may change the thread, by the server's rule: they own its runner or, when that was
 *  deleted, the thread. @param {Thread} thread */
export function isMine(thread) {
  const { me } = getRunners();
  return Boolean(me && thread.owner?.uuid === me.uuid);
}

/** Why a thread failed or stopped; null when it did neither or nobody knows. @param {Thread} thread */
export const whyEnded = (thread) => whyStopped(thread) ?? reasonFor(thread.uuid);

/** Why a thread cannot be opened; null when its terminal is live here. @param {Thread} thread
 *  @returns {string | null} */
export function whyNotOpen(thread) {
  const { runner, me } = getRunners();
  const itsRunner = runner(thread.runner);
  if (thread.state === "new") return "Not started";
  if (thread.state === "waiting")
    return `Waiting for its runner${itsRunner && !itsRunner.online ? ", which is offline" : ""}`;
  const outcome = outcomeOf(thread);
  if (outcome) {
    const reason = whyEnded(thread);
    const word = outcome.charAt(0).toUpperCase() + outcome.slice(1);
    return reason ? `${word}: ${reason}` : word;
  }
  if (!me) return UNKNOWN_USER;
  if (!isMine(thread)) return `${onlyOwner(thread)} can open it`;
  if (threadTerminal(thread.uuid)) return null;
  const executor = thread.run?.executor;
  // Before the machine: connecting it would not bring this terminal here.
  if (executor && executor !== EXECUTOR) return `Its terminal is in ${executor}, not in Herdr`;
  const connection = connectionTo(itsRunner?.machine);
  if (connection && connection.state !== "connected")
    return `On ${machineOf(itsRunner?.machine)?.name}: ${connection.text}`;
  return "No live terminal";
}
