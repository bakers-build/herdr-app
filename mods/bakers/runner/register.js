// runner/register: what the runner module contributes to the registry: the window tasks that load
// the runners and machines, run the starts and stops and follow the runners' signal, the modal Spaces with a project's rows and
// its entry in the project's "..." menu, the machines of a project's runners that Herdr does not have,
// and the palette's Start runner rows.
import { define } from "../core/registry.js";
import { addRow } from "../machine/presenter/add.js";
import { openRoute } from "../core/router.js";
import { projectOf } from "../project/state.js";
import { spaceRows, whyNoRows } from "./checkout.js";
import { showSpace } from "./operations/space.js";
import { startRows } from "./presenter/palette.js";
import { forgetWatches, signalTask } from "./signal.js";
import { enqueue, getRunners, load, requestLoad, serveJobs, serveRequested } from "./store.js";
import Spaces from "./view/spaces.js";

export function register() {
  define("window.task", "runner.load", { every: 60000, run: load });
  define("window.task", "runner.requested", { every: 1000, run: serveRequested });
  define("window.task", "runner.jobs", { every: 1000, run: serveJobs });
  // once per status block, before the first look
  define("window.task", "runner.signal.start", { run: forgetWatches });
  const { every, run } = signalTask();
  define("window.task", "runner.signal", { every, run: () => run() });
  // one object's runners, each with the space of its folder; props.of (a kind in spaces.of), props.id
  define("route", "runner.spaces", {
    view: Spaces,
    open: { kind: "dialog", width: 560, modal: true },
  });
  define("spaces.of", "project", {
    title: (/** @type {string} */ uuid) => projectOf(uuid)?.name ?? "Project",
    rows: spaceRows,
    empty: (/** @type {string} */ uuid) => whyNoRows(uuid) ?? "",
    controls: true,
  });
  define("manage.related", "project-machines", {
    of: "projects",
    label: "Machines not in Herdr",
    order: 0,
    optional: true,
    retry: ["runner.refresh"], // R in Properties
    rows: (/** @type {string} */ uuid) => {
      const its = getRunners().runners.filter((r) => r.project?.uuid === uuid);
      return [...new Set(its.map((r) => r.machine))].map(addRow).filter((row) => row !== null);
    },
  });
  define("project.action", "space", {
    order: 0,
    label: "Spaces...",
    of: (/** @type {string} */ uuid) => ({
      action: ["spaces.open", "project", uuid],
      reason: null,
    }),
  });
  define("palette.rows", "runner.start", { rows: startRows });
  define("action", "runner.start", {
    run: (/** @type {string} */ uuid, /** @type {{ toast?: boolean }} */ o) =>
      enqueue("start", uuid, o),
  });
  define("action", "spaces.open", {
    run: (/** @type {string} */ of, /** @type {string} */ id) =>
      openRoute("runner.spaces", { of, id }),
  });
  define("action", "space.show", { run: showSpace });
  define("action", "runner.refresh", { run: requestLoad });
}
