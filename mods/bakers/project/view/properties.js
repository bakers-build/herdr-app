// project/view/properties (route project.properties): the tab Properties beside the open project: its
// repository and environments, which the middle has read (project/detail.js), and the lists other modules
// add to a project (manage.related of "projects": runners, machines not in Herdr), some drawn by a view
// of their own. Each part fails on its own; R reads all of it again.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { classify } from "../../core/errors.js";
import { front } from "../../core/front.js";
import { viewOf } from "../../core/router.js";
import { follow, poll } from "../../core/signal.js";
import { related, relatedSeen } from "../../ui/components/related.js";
import { failureView, loading } from "../../ui/components/state.js";
import { mono } from "../../ui/components/text.js";
import { canOpen, openUrl } from "../../ui/open-url.js";
import { space, tokens, type } from "../../ui/theme.js";
import { contributed, getDetails, refreshProject } from "../detail.js";
import { environmentFacts, LOADING, missing, NO_ENVIRONMENT } from "../presenter/detail.js";
import { selectedProject } from "../state.js";
import { fact, projectFailure, retry, section } from "./fact.js";

/** An environment; its address is a link only when it can be opened.
 *  @param {import("../model.js").Environment} e */
function environment(e) {
  const t = tokens();
  const url = e.url;
  const link = canOpen(url);
  return h_flex()
    .id(`environment-${e.uuid}`)
    .min_w(0)
    .gap(space.inline)
    .flex_wrap()
    .child(
      div()
        .text_color(link ? t.accent : t.foreground)
        .child(e.name),
    )
    .children(environmentFacts(e).map((v) => div().map(type.meta).text_color(t.muted).child(v)))
    .when(Boolean(url), (el) => el.child(mono(url ?? "").text_color(t.muted)))
    .when(link, (el) =>
      el
        .cursor_pointer()
        .hover((s) => s.bg(t.hover))
        .on_click(() => openUrl(url ?? "")),
    );
}

/** @param {import("../detail.js").Part} part @param {string} uuid */
function environments(part, uuid) {
  const failure = classify(part.error);
  const rows = /** @type {import("../model.js").Environment[]} */ (part.data ?? []);
  /** @type {any[]} */
  const children = failure ? [failureView(failure, retry(uuid))] : [];
  if (rows.length) children.push(...rows.map(environment));
  else if (!failure)
    children.push(
      div()
        .text_color(tokens().muted)
        .child(part.data ? NO_ENVIRONMENT : LOADING),
    );
  return section("environments", "Environments", children);
}

export default class ProjectProperties {
  /** @type {import("gpui-kit").FocusHandle} init sets it */
  handle = /** @type {any} */ (null);
  /** @type {Record<string, any>} the views of the contributions that draw themselves, by list */
  views = {};

  /** @param {unknown} _props @param {import("gpui-kit").AsyncContext} cx */
  init(_props, cx) {
    this.handle = cx.focus_handle();
    for (const r of contributed()) {
      const View = r.route ? viewOf(r.route) : null;
      if (View) this.views[r.id] = new View({ view: r.route });
    }
    follow(cx);
    poll(cx, () => {
      const uuid = selectedProject();
      if (!uuid || front() !== "project") return null;
      return contributed().map((r) => relatedSeen(r, uuid));
    });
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
        if (e.keystroke !== "r" || !uuid) return;
        cx.spawn(() => refreshProject(uuid));
        cx.stop_propagation();
      });
    if (!uuid) return root.child(loading("No project selected"));
    const { project, environments: its } = getDetails().get(uuid);
    const failure = projectFailure(project, uuid);
    const repository = project.data?.repository;
    return root.child(
      v_flex()
        .id("project-properties-scroll")
        .flex_1()
        .min_h(0)
        .overflow_y_scrollbar()
        .p(space.stack)
        // One column of its own height: children of the scrolling flex would shrink instead.
        .child(
          v_flex()
            .id("project-properties-content")
            .flex_none()
            .gap(space.stack)
            .children(failure ? [failure] : [])
            .children(
              failure && !project.data
                ? []
                : [
                    fact("repository", "Repository", missing(project.data, "repository"), () => [
                      mono(repository.url),
                      div().text_color(t.muted).child(`Default branch: ${repository.branch}`),
                    ]),
                  ],
            )
            .child(environments(its, uuid))
            .children(related("projects", uuid, this.views)),
        ),
    );
  }
}
