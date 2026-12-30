// project/register: what the project module contributes to the registry: the open project in the
// middle, and what opens it.
import { define } from "../core/registry.js";
import { openProject, projectOf, selectedProject, selectProject } from "./state.js";
import Context from "./view/context.js";
import Properties from "./view/properties.js";

export function register() {
  define("route", "project.context", { view: Context }); // the block project-overview
  define("front.object", "project", {
    width: { weight: 1 }, // a third beside the middle
    id: selectedProject,
    label: (/** @type {string} */ uuid) => projectOf(uuid)?.name ?? "Project",
    open: openProject,
    select: selectProject,
  });
  define("route", "project.properties", { view: Properties });
  define("side.tab", "project-properties", {
    of: "project",
    order: 2,
    label: () => "Properties",
    route: "project.properties",
  });
  define("action", "project.open", { run: (/** @type {string} */ uuid) => openProject(uuid) });
  // a toast's click: bakers.project:<uuid>; without a label it is not in cmd-K
  define("command", "project", {
    run: (/** @type {string} */ uuid) => {
      if (uuid) openProject(uuid);
    },
  });
}
