// runner/register: what the runner module contributes to the registry: the window tasks that load
// the runners and machines, run the starts and stops and follow the runners' signal, the runners of a
// project with their view, the machines of a project's runners that Herdr does not have, the
// palette's Start runner rows, and Open as space.
import { define } from "../core/registry.js";
import { addRow } from "../machine/presenter/add.js";
import { whyNoCheckout } from "./checkout.js";
import { openSpace, showSpace } from "./operations/space.js";
import { runnerRow } from "./presenter/detail.js";
import { startRows } from "./presenter/palette.js";
import { forgetWatches, signalTask } from "./signal.js";
import { enqueue, getRunners, load, requestLoad, serveJobs, serveRequested } from "./store.js";
import ProjectRunners from "./view/project.js";

/** Whether the runners were read, and why the last read failed. */
const state = () => {
  const { updated, error } = getRunners();
  return { loaded: updated !== null, error };
};

export function register() {
  define("window.task", "runner.load", { every: 60000, run: load });
  define("window.task", "runner.requested", { every: 1000, run: serveRequested });
  define("window.task", "runner.jobs", { every: 1000, run: serveJobs });
  // once per status block, before the first look
  define("window.task", "runner.signal.start", { run: forgetWatches });
  const { every, run } = signalTask();
  define("window.task", "runner.signal", { every, run: () => run() });
  define("route", "runner.project", { view: ProjectRunners }); // drawn by project.context
  define("manage.related", "project-runners", {
    of: "projects",
    label: "Runners",
    order: 0,
    route: "runner.project",
    rows: (/** @type {string} */ uuid) =>
      getRunners()
        .runners.filter((r) => r.project?.uuid === uuid)
        .map(runnerRow),
    state,
    retry: ["runner.refresh"],
  });
  define("manage.related", "project-machines", {
    of: "projects",
    label: "Machines not in Herdr",
    order: 0,
    optional: true,
    rows: (/** @type {string} */ uuid) => {
      const its = getRunners().runners.filter((r) => r.project?.uuid === uuid);
      return [...new Set(its.map((r) => r.machine))].map(addRow).filter((row) => row !== null);
    },
  });
  define("project.action", "space", {
    order: 0,
    label: "Open as space",
    of: (/** @type {string} */ uuid) => ({
      action: ["space.open", uuid],
      reason: whyNoCheckout(uuid),
    }),
  });
  define("palette.rows", "runner.start", { rows: startRows });
  define("action", "runner.start", {
    run: (/** @type {string} */ uuid, /** @type {{ toast?: boolean }} */ o) =>
      enqueue("start", uuid, o),
  });
  define("action", "space.open", { run: openSpace });
  define("action", "space.show", { run: showSpace });
  define("action", "runner.refresh", { run: requestLoad });
}
