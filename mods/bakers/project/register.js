// project/register: what the project module contributes to the registry: the Projects filter's
// popup, opened from its control in the Tickets list's filter bar, and its list and detail in the
// overlay.
import { define } from "../core/registry.js";
import { loadChoices, projectChoices, projectError } from "./state.js";
import ProjectDetail from "./view/detail.js";
import Filter from "./view/filter.js";

export function register() {
  define("route", "project.filter", { view: Filter, open: { kind: "popup", width: 260 } });
  define("route", "project.detail", { view: ProjectDetail }); // drawn by shell.manage
  // read once; a failed list is read again
  define("window.task", "project.load", {
    every: 60000,
    run: () => loadChoices().catch(() => null),
  });
  define("manage.section", "projects", {
    order: 2,
    label: "Projects",
    route: "project.detail",
    rows: () =>
      projectChoices().map((p) => ({ id: p.uuid, label: p.name, note: p.workspace?.name ?? "" })),
    state: () => ({
      loaded: projectChoices().length > 0,
      error: projectError(),
    }),
  });
}
