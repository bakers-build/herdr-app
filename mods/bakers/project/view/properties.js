// project/view/properties (route project.properties): the tab Properties beside the open project: its
// repository, default branch and environments, which the middle has read (project/detail.js). Each part
// fails on its own; R reads all of it again.
import { div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { classify } from "../../core/errors.js";
import { get } from "../../core/registry.js";
import { tabShows } from "../../core/side.js";
import { follow } from "../../core/signal.js";
import { ruled } from "../../ui/components/list-row.js";
import { part, property, propertyList } from "../../ui/components/property.js";
import { failureView, loading } from "../../ui/components/state.js";
import { plainMono } from "../../ui/components/text.js";
import { keyboardHolder } from "../../ui/keyboard.js";
import { canOpen, openUrl } from "../../ui/open-url.js";
import { radius, space, tokens, type } from "../../ui/theme.js";
import { getDetails } from "../detail.js";
import { environmentLine, LOADING, missing, NO_ENVIRONMENT } from "../presenter/detail.js";
import { selectedProject } from "../state.js";
import { projectFailure, retry } from "./fact.js";

/** An environment; its address opens when it can.
 *  @param {import("../model.js").Environment} e */
function environment(e) {
  const t = tokens();
  const url = e.url ?? "";
  return v_flex()
    .id(`environment-${e.uuid}`)
    .min_w(0)
    .px(space.inline)
    .py(space.stack)
    .gap(space.inline_sm)
    .rounded(radius.sm)
    .child(div().map(type.label).text_color(t.muted).child(environmentLine(e)))
    .when(Boolean(url), (el) => el.child(div().min_w(0).truncate().child(url)))
    .when(canOpen(url), (el) =>
      el
        .cursor_pointer()
        .tooltip(url)
        .hover((s) => s.bg(t.hover))
        .on_click(() => openUrl(url)),
    );
}

/** @param {import("../detail.js").Part} part @param {string} uuid */
function environments(part, uuid) {
  const failure = classify(part.error);
  const rows = /** @type {import("../model.js").Environment[]} */ (part.data ?? []);
  const none = part.data ? NO_ENVIRONMENT : LOADING;
  return v_flex()
    .id("project-environments")
    .gap(space.inline_xs)
    .children(failure ? [failureView(failure, retry(uuid))] : [])
    .children(
      rows.length || failure
        ? ruled(rows.map(environment))
        : [
            div()
              .px(space.inline)
              .py(space.inline_xs)
              .map(type.label)
              .text_color(tokens().muted)
              .child(none),
          ],
    );
}

/** @param {import("../detail.js").Part} part */
function repository({ data }) {
  const none = missing(data, "repository");
  const row = (
    /** @type {string} */ id,
    /** @type {string} */ label,
    /** @type {string} */ field,
  ) => property(id, label, [none ?? plainMono(data.repository[field])], { muted: Boolean(none) });
  return [row("repository", "Repository", "url"), row("branch", "Default branch", "branch")];
}

export default class ProjectProperties {
  /** @type {import("gpui-kit").FocusHandle} init sets it */
  handle = /** @type {any} */ (null);

  /** @param {unknown} _props @param {import("gpui-kit").AsyncContext} cx */
  init(_props, cx) {
    this.handle = cx.focus_handle();
    const shown = () => tabShows("project", "project-properties");
    follow(cx, keyboardHolder("project-properties", this.handle, shown));
  }

  render() {
    const t = tokens();
    const uuid = selectedProject();
    const root = v_flex()
      .id("project-properties")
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
    const { project, environments: its } = getDetails().get(uuid);
    const failure = projectFailure(project, uuid);
    return root.child(
      v_flex()
        .id("project-properties-scroll")
        .flex_1()
        .min_h(0)
        .overflow_y_scrollbar()
        .p(space.inline)
        // One column of its own height: children of the scrolling flex would shrink instead.
        .child(
          propertyList("project-properties-content", [
            ...(failure ? [failure] : []),
            ...(failure && !project.data ? [] : repository(project)),
            part("Environments"),
            environments(its, uuid),
          ]),
        ),
    );
  }
}
