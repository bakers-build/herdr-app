// thread/presenter/groups: the threads beside the open project in two groups: those that go on and those
// that were resolved, failed or stopped. Which one is open is kept for all projects together. A thread that
// must be seen stands below its heading also while the group is closed (store.js reveal).
import { shared } from "herdr";
import { share } from "../../core/signal.js";
import { mainThread } from "../main.js";
import { byAge } from "../model.js";
import { isReopening } from "../operations/thread.js";
import { isMine } from "../rules.js";
import { hideRevealed, isRevealed, threadsOf } from "../store.js";
import { threadRow } from "./list.js";

/** @typedef {import("../model.js").Thread} Thread */

const OPEN = "bakers.threadGroups";
const LABELS = { active: "Active threads", resolved: "Resolved threads" };
/** @typedef {keyof typeof LABELS} GroupId */

/** @returns {Record<GroupId, boolean>} */
const openGroups = () => ({
  active: true,
  resolved: false,
  .../** @type {any} */ (shared(OPEN)),
});

/** The project's threads of a group but its conversation, which has a tab of its own.
 *  @param {string} project @param {GroupId} id */
function threadsIn(project, id) {
  const main = mainThread(project)?.uuid;
  return threadsOf(project)
    .filter((t) => t.uuid !== main)
    .filter((t) => (t.state !== "ended" || isReopening(t.uuid)) === (id === "active"))
    .sort(byAge);
}

/** How many go on or wait for their start. @param {string} project */
export const threadCount = (project) => threadsIn(project, "active").length;

/** @param {string} project @returns {import("../../core/side.js").Group[]} */
export const threadGroups = (project) =>
  /** @type {GroupId[]} */ (["active", "resolved"]).flatMap((id) => {
    const threads = threadsIn(project, id);
    if (!threads.length) return [];
    const open = openGroups()[id];
    const seen = open ? threads : threads.filter((t) => isRevealed(t.uuid) && isMine(t));
    return [
      {
        id,
        label: LABELS[id],
        count: threads.length,
        open,
        toggle: ["thread.group", id],
        rows: seen.map(threadRow),
      },
    ];
  });

/** Opens or closes a group; what was only in sight goes back to its own. @param {GroupId} id */
export function toggleGroup(id) {
  const open = openGroups();
  hideRevealed();
  share(OPEN, { ...open, [id]: !open[id] });
}
