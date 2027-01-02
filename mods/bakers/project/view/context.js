// project/view/context (route project.context, the block project-overview, the tab Overview): what the
// open project (shared bakers.project) is about: its figures, its epics (view/overview.js) and its
// description. The rest of it stands in the header (presenter/head.js)
// and in the tab Properties (view/properties.js). This view has the project read (project/detail.js),
// also while its conversation covers it, but only with the project in front: one just selected, one
// opened again (bakers.projectAt), and on R.
import { shared } from "herdr";
import { front } from "../../core/front.js";
import { leftShows } from "../../core/left.js";
import { get } from "../../core/registry.js";
import { follow, signal } from "../../core/signal.js";
import { panel, scrolled } from "../../ui/components/panel.js";
import { loading } from "../../ui/components/state.js";
import { keyboardHolder } from "../../ui/keyboard.js";
import { description } from "../components/description.js";
import { getDetails, loadProject } from "../detail.js";
import { missing } from "../presenter/detail.js";
import { loadChoices, selectedProject } from "../state.js";
import { projectFailure } from "./fact.js";
import { epicList, statistics } from "./overview.js";

const CHECK_MS = 300;

export default class ProjectPanel {
  /** @type {import("gpui-kit").FocusHandle} init sets it */
  handle = /** @type {any} */ (null);
  /** @type {string | null} what the last read was for: project and when it was opened */
  key = null;

  /** @param {unknown} _props @param {import("gpui-kit").AsyncContext} cx */
  init(_props, cx) {
    this.handle = cx.focus_handle();
    // The list names the project until its own read lands.
    cx.spawn(async (cx) => {
      await loadChoices().catch(() => null);
      cx.notify();
    });
    this.check(cx);
    cx.timer.every(CHECK_MS, (cx) => this.check(cx));
    const shown = () => leftShows("project-overview");
    follow(cx, keyboardHolder("project-overview", this.handle, shown));
  }

  /** @param {import("gpui-kit").Context} cx */
  check(cx) {
    if (getDetails().expire()) signal();
    const uuid = selectedProject();
    if (!uuid || front() !== "project") return;
    const key = `${uuid}|${shared("bakers.projectAt") ?? ""}`;
    if (key === this.key) return;
    this.key = key;
    cx.spawn(() => loadProject(uuid));
  }

  /** @param {string} uuid */
  parts(uuid) {
    const { project, figures, epics: its } = getDetails().get(uuid);
    const failure = projectFailure(project, uuid, { inset: true });
    const about = {
      text: project.data?.description ?? "",
      none: missing(project.data, "description"),
    };
    const sections = [
      ...(failure ? [failure] : []),
      ...statistics(uuid, figures),
      ...epicList(uuid, its),
      ...(failure && !project.data ? [] : [description(about)]),
    ];
    return [scrolled("project", sections, "sections")];
  }

  render() {
    const uuid = selectedProject();
    return panel("project-panel", {
      focus: this.handle,
      onKey: (e, cx) => {
        if (!uuid || !get("front.object", "project").keys(uuid, e.keystroke, cx)) return;
        cx.stop_propagation();
      },
      children: uuid ? this.parts(uuid) : [loading("No project selected")],
    });
  }
}
