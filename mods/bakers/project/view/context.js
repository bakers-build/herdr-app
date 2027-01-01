// project/view/context (route project.context, the block project-overview, the tab Overview): what the
// open project (shared bakers.project) is about: its figures, its epics (view/overview.js) and its
// description. The rest of it stands in the header (presenter/head.js)
// and in the tab Properties (view/properties.js). This view has the project read (project/detail.js),
// also while its conversation covers it, but only with the project in front: one just selected, one
// opened again (bakers.projectAt), and on R.
import { div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { shared } from "herdr";
import { front } from "../../core/front.js";
import { get } from "../../core/registry.js";
import { follow, poll, signal } from "../../core/signal.js";
import { loading } from "../../ui/components/state.js";
import { space, tokens, type } from "../../ui/theme.js";
import { getDetails, loadProject } from "../detail.js";
import { missing } from "../presenter/detail.js";
import { epicRows } from "../presenter/overview.js";
import { loadChoices, selectedProject } from "../state.js";
import { projectFailure } from "./fact.js";
import { epics, statistics } from "./overview.js";

const CHECK_MS = 300;

/** What the project is about. @param {import("../model.js").ProjectDetail | null} project null: not read yet */
function description(project) {
  const none = missing(project, "description");
  return v_flex()
    .id("project-description")
    .px(space.group)
    .gap(space.inline_xs)
    .child(div().map(type.item_title).child("Description"))
    .child(
      none ? div().text_color(tokens().muted).child(none) : div().child(project?.description ?? ""),
    );
}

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
    follow(cx);
    // whether an epic's run waits: Herdr tells no change of its terminals
    poll(cx, () => {
      const uuid = selectedProject();
      if (!uuid || front() !== "project") return null;
      return epicRows(getDetails().get(uuid).epics.data ?? []).map((e) => e.dot);
    });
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

  render() {
    const t = tokens();
    const uuid = selectedProject();
    const root = v_flex()
      .id("project-panel")
      .size_full()
      .min_h(0)
      .bg(t.surface)
      .map(type.body)
      .text_color(t.foreground)
      .track_focus(this.handle)
      .on_mouse_down("left", () => this.handle.focus())
      .on_key_down((e, cx) => {
        if (!uuid || !get("front.object", "project").keys(uuid, e.keystroke, cx)) return;
        cx.stop_propagation();
      });
    if (!uuid) return root.child(loading("No project selected"));
    const { project, figures, epics: its } = getDetails().get(uuid);
    const failure = projectFailure(project, uuid);
    return root.child(
      v_flex()
        .id("project-scroll")
        .flex_1()
        .min_h(0)
        .overflow_y_scrollbar()
        .py(space.group)
        // One column of its own height: children of the scrolling flex would shrink instead.
        .child(
          v_flex()
            .id("project-content")
            .flex_none()
            .gap(space.part)
            .children(failure ? [div().px(space.group).child(failure)] : [])
            .children(statistics(uuid, figures))
            .children(epics(uuid, its))
            .children(failure && !project.data ? [] : [description(project.data)]),
        ),
    );
  }
}
