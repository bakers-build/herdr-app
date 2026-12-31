// thread/view/threads (route thread.list): the tab Threads beside the open project: all its threads,
// the main one marked. A click on the main thread goes to the middle, where its terminal is; another
// one's terminal opens in the overlay.
import { front } from "../../core/front.js";
import { follow, poll } from "../../core/signal.js";
import { selectedProject } from "../../project/state.js";
import { relatedList, relatedPage, relatedSeen } from "../../ui/components/related.js";
import { isMain } from "../main.js";
import { threadRow } from "../presenter/list.js";
import { whyNoNew } from "../rules.js";
import { stateOf, threadsOf } from "../store.js";

const THREADS = {
  id: "project-threads",
  label: "Threads",
  rows: (/** @type {string} */ project) =>
    threadsOf(project).map((t) => threadRow(t, isMain(t.uuid))),
  state: stateOf,
  tool: (/** @type {string} */ project) => ({
    label: "New thread",
    action: ["thread.new", project],
    reason: whyNoNew(project),
  }),
  open: (/** @type {string} */ uuid) => [isMain(uuid) ? "thread.focus" : "thread.open", uuid],
  retry: ["thread.refresh"],
};

export default class Threads {
  /** @param {unknown} _props @param {import("gpui-kit").AsyncContext} cx */
  init(_props, cx) {
    follow(cx);
    poll(cx, () => {
      const project = selectedProject();
      return project && front() === "project" ? relatedSeen(THREADS, project) : null;
    });
  }

  render() {
    const project = selectedProject();
    return relatedPage(project ? relatedList(THREADS, project) : null);
  }
}
