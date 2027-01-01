// thread/presenter/menu: the menu "..." of a thread of the user's own. What is known to be impossible is off
// and says why; what only bakers or the runner can know stays on, and the refusal is shown.
import { isReopening } from "../operations/thread.js";

/** @typedef {import("../model.js").Thread} Thread */
/** @typedef {import("../../core/actions.js").MenuItem} MenuItem */

const REOPENING = "It is being reopened";
const OPEN_RUN = "Its runner has not closed the last run yet";

/** Whether its runner has yet to close the last run; without a runner nobody will. @param {Thread} t */
export const waitsForClose = (t) => t.runner !== null && t.run?.closed === false;

/** @param {Thread} t @returns {string | null} */
function whyNoReopen(t) {
  if (t.runner === null) return "Its runner was deleted";
  if (isReopening(t.uuid)) return REOPENING;
  if (!t.run) return "It never ran";
  return waitsForClose(t) ? OPEN_RUN : null;
}

/** @param {Thread} t @returns {string | null} */
function whyNoDelete(t) {
  if (t.state === "waiting" || t.state === "running") return "Resolve it first";
  if (isReopening(t.uuid)) return REOPENING;
  return waitsForClose(t) ? OPEN_RUN : null;
}

/** @param {Thread} t @returns {MenuItem[]} */
export const threadMenu = (t) => [
  t.state === "ended"
    ? { label: "Reopen", action: ["thread.reopen", t.uuid], reason: whyNoReopen(t) }
    : { label: "Resolve...", action: ["thread.resolve", t.uuid] },
  { label: "Delete...", action: ["thread.delete", t.uuid], danger: true, reason: whyNoDelete(t) },
];
