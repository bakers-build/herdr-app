// project/presenter/head: the open project as the header shows it (shell/view/head.js draws it): its
// name, its group and its ticket key; and its Actions menu, which modules fill (project.action).
import { all } from "../../core/registry.js";
import { getDetails } from "../detail.js";
import { projectOf } from "../state.js";

/** @param {string} uuid @returns {import("../../core/side.js").Head} */
export function head(uuid) {
  const p = getDetails().get(uuid).project.data ?? projectOf(uuid);
  const facts = [
    { label: "Group", value: p?.group },
    { label: "Ticket key", value: p?.key, mono: true },
  ];
  return {
    title: p?.name ?? "Project",
    facts: /** @type {import("../../core/side.js").Head["facts"]} */ (facts.filter((f) => f.value)),
    links: [],
  };
}

/** What one can do with the project now, with the reason where not. @param {string} uuid
 *  @returns {import("../../core/actions.js").MenuItem[]} */
export const actions = (uuid) =>
  projectOf(uuid) === null
    ? []
    : all("project.action").map(({ label, keys, separator, of }) => ({
        label: typeof label === "function" ? label(uuid) : label,
        keys,
        separator,
        ...of(uuid),
      }));
