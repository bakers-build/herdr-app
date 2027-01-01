// thread/reads: what the thread module reads when something is stale (core/stale.js): the threads of the
// project in front. An entry is a project, so one started or ended here is read at once.
import { front } from "../core/front.js";
import { selectedProject } from "../project/state.js";
import { drop, markStale, readThreads, stateOf } from "./store.js";

export const reads = {
  // a run may change without its thread
  types: ["threads", "runs"],
  onScreen: () => front() === "project" && selectedProject() !== null,
  /** @param {string} _type @param {boolean} full */
  stale: (_type, full) => markStale({ full }),
  drop,
  behind() {
    const project = selectedProject();
    return project && stateOf(project).error ? ["threads"] : [];
  },
  /** @param {{ full: boolean, changed: import("../core/changes.js").Uuids | null }} o */
  async read({ full, changed }) {
    const project = selectedProject();
    markStale({ full, but: project });
    if (project) await readThreads(project, changed);
  },
  /** @param {string} _type @param {string} project */
  one: (_type, project) => readThreads(project),
  /** The store keeps why with the project, also of a read that does not answer (openStale). */
  failed() {},
};
