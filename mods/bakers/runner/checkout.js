// runner/checkout: a project's rows in the modal Spaces: its runners, whoever's they are, on the
// machines Herdr is connected to, online or not; and why there is none.
import { connectionTexts, inOrder, ownerName, rowAt, whyUnread } from "./presenter/spaces.js";
import { getRunners } from "./store.js";

/** @param {string} project */
const runnersOf = (project) => getRunners().runners.filter((r) => r.project?.uuid === project);

/** @param {string} project @returns {import("./presenter/spaces.js").SpaceRow[]} */
export const spaceRows = (project) =>
  inOrder(
    runnersOf(project).map((r) =>
      rowAt(r.machine, {
        runner: r.uuid,
        label: r.label,
        online: r.online,
        owner: ownerName(r),
        folder: r.folder,
        name: r.project?.name ?? "",
        reason: r.folder ? null : "The folder of this runner is not known",
      }),
    ),
  );

/** Why the project has no row; null when it has one. What was read before a failed read still
 *  counts. @param {string} project @returns {string | null} */
export function whyNoRows(project) {
  if (spaceRows(project).length) return null;
  const unread = whyUnread();
  if (unread) return unread;
  const its = runnersOf(project);
  if (!its.length) return "This project has no runner";
  return (
    connectionTexts(its.map((r) => r.machine)) ||
    "The machine of a runner in this project is not known"
  );
}
