// project/view/filter (route project.filter): the Projects filter of the Tickets list, a popup
// from its control in the filter bar. Every readable project under its workspace (a muted
// heading); Enter or a click chooses or unchooses a project and keeps the popup open, All
// projects clears the choice and closes it. It only chooses (shared bakers.projects): a popup's
// tasks end when it closes, so the Tickets list, a long-lived copy, filters by the choice. The
// counts come from the list, shared as bakers.projectCounts.
import { shared } from "herdr";
import { PopupList } from "../../ui/components/menu.js";
import { filterRows } from "../presenter/filter.js";
import {
  currentProjects,
  loadChoices,
  projectChoices,
  projectError,
  pruneProjects,
  setProjects,
  toggleProject,
  workspaceGroups,
} from "../state.js";

export default class ProjectFilter extends PopupList {
  width = 260;
  loaded = false;

  /** A popup is a fresh copy of the mod: it lists the projects it shows.
   *  @param {unknown} props @param {import("gpui-kit").AsyncContext} cx */
  init(props, cx) {
    super.init(props, cx);
    cx.spawn(async (cx) => {
      try {
        await loadChoices();
        pruneProjects(projectChoices().map((p) => p.uuid));
      } catch {
        // projectError() names it in the rows
      }
      this.loaded = true;
      cx.notify();
    });
  }

  /** @param {any} cx */
  all(cx) {
    setProjects([]);
    this.close();
    cx?.notify?.();
  }

  items() {
    // All projects is always offered: a choice can be cleared also without the project list
    const all = {
      key: "all",
      label: "All projects",
      current: !currentProjects().length,
      choose: (/** @type {any} */ cx) => this.all(cx),
    };
    const error = projectError();
    if (error && !projectChoices().length)
      return [
        all,
        {
          key: "error",
          label: `Projects could not be loaded: ${error?.message ?? error}`,
          disabled: true,
        },
      ];
    if (!projectChoices().length)
      return [
        all,
        {
          key: "loading",
          label: this.loaded ? "No readable projects" : "Loading projects…",
          disabled: true,
        },
      ];
    const counts = /** @type {Record<string, number>} */ (shared("bakers.projectCounts") ?? {});
    return filterRows(workspaceGroups(), currentProjects(), counts).map((r) => ({
      ...r,
      choose: (/** @type {any} */ cx) => {
        if (r.all) return this.all(cx);
        toggleProject(r.project);
        cx?.notify?.();
      },
    }));
  }
}
