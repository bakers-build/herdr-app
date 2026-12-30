// project/register: what the project module contributes to the registry: the Projects tab with its
// list, the open project in the middle, and the Projects filter's popup, opened from
// its control in the Tickets list's filter bar.
import { define } from "../core/registry.js";
import { openProject, projectOf, selectedProject } from "./state.js";
import Context from "./view/context.js";
import Filter from "./view/filter.js";
import List from "./view/list.js";

export function register() {
  // Only a home tab: a project opens in the panel, never as a tab.
  define("tab", "project", { home: { name: "Projects", route: "project.list", index: 2 } });
  define("route", "project.list", { view: List }); // tab "Projects"
  define("route", "project.context", { view: Context }); // the block project-overview
  define("route", "project.filter", { view: Filter, open: { kind: "popup", width: 260 } });
  define("front.object", "project", {
    width: { weight: 1 }, // a third beside the middle
    id: selectedProject,
    label: (/** @type {string} */ uuid) => projectOf(uuid)?.name ?? "Project",
  });
  define("action", "project.open", { run: openProject });
  // a toast's click: bakers.project:<uuid>; without a label it is not in cmd-K
  define("command", "project", {
    run: (/** @type {string} */ uuid) => {
      if (uuid) openProject(uuid);
    },
  });
}
