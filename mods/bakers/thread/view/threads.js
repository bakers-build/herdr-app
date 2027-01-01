// thread/view/threads (route thread.list): the tab Threads beside the open project: its threads but
// the conversation, which has a tab in the middle. A click on a running one opens its terminal in the
// overlay.
import { front } from "../../core/front.js";
import { chosenTab } from "../../core/side.js";
import { follow, poll } from "../../core/signal.js";
import { selectedProject } from "../../project/state.js";
import { relatedList, relatedPage, relatedSeen } from "../../ui/components/related.js";
import { Hover } from "../../ui/hover.js";
import { mainThread } from "../main.js";
import { threadRow } from "../presenter/list.js";
import { whyNoNew } from "../rules.js";
import { stateOf, threadsOf } from "../store.js";

/** The project's threads but its conversation, which has a tab of its own. @param {string} project */
function listed(project) {
  const main = mainThread(project)?.uuid;
  return threadsOf(project).filter((t) => t.uuid !== main);
}

/** How many go on or wait for their start. @param {string} project */
export const threadCount = (project) => listed(project).filter((t) => t.state !== "ended").length;

const THREADS = {
  rows: (/** @type {string} */ project) => listed(project).map(threadRow),
  state: stateOf,
  add: (/** @type {string} */ project) => ({
    label: "New thread",
    action: ["thread.new", project],
    reason: whyNoNew(project),
  }),
  retry: ["thread.refresh"],
};

export default class Threads {
  hover = new Hover();
  /** @type {string | null} the project whose threads are on screen */
  drawn = null;

  /** @param {unknown} _props @param {import("gpui-kit").AsyncContext} cx */
  init(_props, cx) {
    follow(cx);
    poll(cx, () => {
      const project = front() === "project" ? selectedProject() : null;
      // the view stays while it is not drawn, and hears nothing of the pointer that left
      const drawn = project && chosenTab("project", project)?.id === "threads" ? project : null;
      if (drawn !== this.drawn) this.hover.at = null;
      this.drawn = drawn;
      return project ? relatedSeen(THREADS, project) : null;
    });
  }

  render() {
    const project = selectedProject();
    return relatedPage(project ? relatedList(THREADS, project, this.hover) : null);
  }
}
