// project/register: what the project module contributes to the registry: the open project in the
// middle, and what opens it.
import { perform } from "../core/actions.js";
import { nextLeft } from "../core/left.js";
import { all, define } from "../core/registry.js";
import { openUrl } from "../ui/open-url.js";
import { choosePeriod, loadProject, reads } from "./detail.js";
import { actions, head } from "./presenter/head.js";
import { NO_ADDRESS } from "./presenter/detail.js";
import { isPinned, setPinned } from "./pins.js";
import { webUrl } from "./repository.js";
import { openProject, projectOf, selectedProject, selectProject } from "./state.js";
import Context from "./view/context.js";
import Properties from "./view/properties.js";

/** @param {string} uuid */
function addressOf(uuid) {
  const p = projectOf(uuid);
  return p ? webUrl(p) : null;
}

/** Reads the project again, and what other modules show of it (project.refresh). @param {string} uuid */
function refresh(uuid) {
  for (const { run } of all("project.refresh")) run(uuid);
  return loadProject(uuid);
}

/** The open project's keys: R reads it again, D goes to its next tab, A opens its actions; true when one
 *  acted. @param {string} uuid @param {string} k @param {import("gpui-kit").Context} cx */
function projectKey(uuid, k, cx) {
  if (k === "r") cx.spawn(() => refresh(uuid));
  else if (k === "d") nextLeft("project", uuid);
  else if (k === "a") void perform(["object.actions"]);
  else return false;
  return true;
}

export function register() {
  define("route", "project.context", { view: Context }); // the block project-overview
  define("front.object", "project", {
    width: { px: 368 },
    id: selectedProject,
    label: (/** @type {string} */ uuid) => projectOf(uuid)?.name ?? "Project",
    open: openProject,
    select: selectProject,
    head,
    actions,
    keys: projectKey,
  });
  define("left.tab", "overview", {
    of: "project",
    order: 1,
    label: () => "Overview",
    child: "project-overview",
  });
  define("project.action", "pin", {
    order: 2,
    separator: true,
    label: (/** @type {string} */ uuid) => (isPinned(uuid) ? "Unpin project" : "Pin project"),
    of: (/** @type {string} */ uuid) => ({ action: ["project.pin", uuid], reason: null }),
  });
  define("action", "project.pin", {
    run: (/** @type {string} */ uuid) => setPinned(uuid, !isPinned(uuid)),
  });
  define("project.action", "web", {
    order: 3,
    label: "Open on the web",
    of: (/** @type {string} */ uuid) => ({
      action: ["project.web", uuid],
      reason: addressOf(uuid) ? null : NO_ADDRESS,
    }),
  });
  define("action", "project.web", {
    run: (/** @type {string} */ uuid) => openUrl(addressOf(uuid) ?? ""),
  });
  define("action", "project.period", { lasts: true, run: choosePeriod });
  define("reads", "project", reads);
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
