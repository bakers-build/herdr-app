// ticket/view/project-runs (route ticket.project-runs): the tab Runs beside the open project: its
// tickets with an active run, the longest first. A click shows the run's terminal in the overlay when
// it is here; when it is not, the row says why and a click opens the ticket.
import { terminals } from "herdr";
import { front } from "../../core/front.js";
import { follow, poll } from "../../core/signal.js";
import { selectedProject } from "../../project/state.js";
import { relatedList, relatedPage, relatedSeen } from "../../ui/components/related.js";
import { needsYou } from "../needs.js";
import { runRows } from "../presenter/runs.js";
import { getStore, loadError, loadExpired } from "../store.js";
import { runReason, runTerminal } from "../terminal.js";

const RUNS = {
  rows: (/** @type {string} */ project) =>
    runRows(getStore().records(), project, {
      why: (r) =>
        runReason(
          { runs: r.run ? [r.run] : [], claim_machine: r.machine },
          runTerminal(r.id, r.uuid),
        ),
      needs: (r) => needsYou(r.id, r.uuid),
    }),
  state: () => {
    loadExpired();
    return { loaded: getStore().updated !== null, error: loadError() };
  },
  retry: ["ticket.refresh"],
};

/** How many runs there are. @param {string} project */
export const runCount = (project) =>
  getStore()
    .records()
    .filter((/** @type {any} */ r) => r.project === project && r.run && !r.closed).length;

export default class ProjectRuns {
  /** @param {unknown} _props @param {import("gpui-kit").AsyncContext} cx */
  init(_props, cx) {
    follow(cx);
    poll(cx, () => {
      const project = selectedProject();
      if (!project || front() !== "project") return null;
      // the rows name terminals, whose changes Herdr does not tell
      return [relatedSeen(RUNS, project), terminals().length];
    });
  }

  render() {
    const project = selectedProject();
    return relatedPage(project ? relatedList(RUNS, project) : null);
  }
}
