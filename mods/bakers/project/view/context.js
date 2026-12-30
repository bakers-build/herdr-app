// project/view/context (route project.context, the right panel's child "project"): the open project,
// read only but for the lists that act. It follows the selected project (shared bakers.project) and draws, top to bottom in
// one scroll: its name, key and workspace with Show tickets, Open on the web and what other
// modules let one do with a project (project.action); description,
// repository and environments, which it reads (project/detail.js); then the lists other modules add
// to a project (manage.related of "projects"), some drawn by a view of their own. It reads only while the panel shows it: a project
// just selected, one opened again (bakers.projectAt), and on R. Each part fails on its own.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { shared } from "herdr";
import { perform } from "../../core/actions.js";
import { classify } from "../../core/errors.js";
import { panelShows } from "../../core/herdr.js";
import { all } from "../../core/registry.js";
import { viewOf } from "../../core/router.js";
import { follow } from "../../core/signal.js";
import { button } from "../../ui/components/button.js";
import { related } from "../../ui/components/related.js";
import { failureView, loading } from "../../ui/components/state.js";
import { heading, mono } from "../../ui/components/text.js";
import { canOpen, openUrl } from "../../ui/open-url.js";
import { tokens, UI_FONT } from "../../ui/theme.js";
import { ProjectDetails } from "../detail.js";
import {
  environmentFacts,
  LOADING,
  missing,
  NO_ADDRESS,
  NO_ENVIRONMENT,
} from "../presenter/detail.js";
import { webUrl } from "../repository.js";
import { loadChoices, projectOf, selectedProject } from "../state.js";

const CHECK_MS = 300;

/** The lists other modules add to a project. */
const contributed = () => all("manage.related").filter((r) => r.of === "projects");
/** What other modules let one do with it now: a button each, off with a reason.
 *  @param {string} uuid @returns {{ id: string, label: string, action: any[], reason: string | null }[]} */
const actionsOf = (uuid) =>
  all("project.action").map(({ id, label, of }) => ({ id, label, ...of(uuid) }));

export default class ProjectPanel {
  /** @type {import("gpui-kit").FocusHandle} init sets it; never focused from here but by a press */
  handle = /** @type {any} */ (null);
  details = new ProjectDetails();
  /** @type {string | null} what the last read was for: project and when it was opened */
  key = null;
  /** @type {string | null} what the other modules' parts last held, to redraw only on a change */
  seen = null;
  /** @type {Record<string, any>} the views of the contributions that draw themselves, by list */
  views = {};

  /** @param {unknown} _props @param {import("gpui-kit").AsyncContext} cx */
  init(_props, cx) {
    this.handle = cx.focus_handle();
    for (const r of contributed()) {
      const View = r.route ? viewOf(r.route) : null;
      if (View) this.views[r.id] = new View({ view: r.route });
    }
    // The list names the project until its own read lands.
    cx.spawn(async (cx) => {
      await loadChoices().catch(() => null);
      cx.notify();
    });
    this.check(cx);
    cx.timer.every(CHECK_MS, (cx) => this.check(cx));
    follow(cx); // the numbers and rows of other modules, as soon as they change
  }

  /** @param {import("gpui-kit").Context} cx */
  check(cx) {
    if (this.details.expire()) cx.notify();
    const uuid = selectedProject();
    if (!uuid || !panelShows("project")) return;
    const seen = JSON.stringify([
      actionsOf(uuid),
      contributed().map((r) => {
        const state = r.state?.(uuid);
        return [r.rows(uuid), r.tool?.(uuid), state?.loaded, classify(state?.error)?.message];
      }),
    ]);
    if (seen !== this.seen) {
      this.seen = seen;
      cx.notify();
    }
    const key = `${uuid}|${shared("bakers.projectAt") ?? ""}`;
    if (key === this.key) return;
    this.key = key;
    this.load(uuid, cx);
  }

  /** @param {string} uuid @param {import("gpui-kit").Context} cx */
  load(uuid, cx) {
    cx.spawn(async (cx) => {
      await this.details.load(uuid, () => cx.notify());
    });
    cx.notify();
  }

  /** Reads the project and what the other modules show of it again.
   *  @param {string} uuid @param {import("gpui-kit").Context} cx */
  refresh(uuid, cx) {
    this.load(uuid, cx);
    for (const r of contributed()) if (r.retry) void perform(r.retry);
  }

  /** @param {string} id @param {string} title @param {any[]} children */
  section(id, title, children) {
    return v_flex().id(id).gap(4).child(heading(title)).children(children);
  }

  /** @param {import("../model.js").Project | null} p @param {string} uuid */
  header(p, uuid) {
    const t = tokens();
    const url = p ? webUrl(p) : null;
    const actions = actionsOf(uuid);
    return v_flex()
      .id("project-header")
      .gap(8)
      .child(
        h_flex()
          .min_w(0)
          .gap(8)
          .items_center()
          .child(
            div()
              .min_w(0)
              .truncate()
              .text_size(18)
              .font_semibold()
              .child(p?.name ?? "Project"),
          )
          .when(Boolean(p?.key), (el) =>
            el.child(
              mono(p?.key ?? "", 12)
                .flex_none()
                .text_color(t.muted),
            ),
          )
          .when(Boolean(p?.workspace), (el) =>
            el.child(
              div()
                .min_w(0)
                .truncate()
                .text_color(t.muted)
                .child(p?.workspace?.name ?? ""),
            ),
          ),
      )
      .child(
        h_flex()
          .gap(8)
          .flex_wrap()
          .child(
            button(
              "project-show-tickets",
              "Show tickets",
              () => void perform(["ticket.ofProject", uuid]),
              { h: 24, size: 12 },
            ),
          )
          .child(
            button("project-web", "Open on the web", () => openUrl(url ?? ""), {
              h: 24,
              size: 12,
              disabled: url === null,
              reason: NO_ADDRESS,
            }),
          )
          .children(
            actions.map((a) =>
              button(`project-action-${a.id}`, a.label, () => void perform(a.action), {
                h: 24,
                size: 12,
                disabled: a.reason !== null,
                reason: a.reason ?? "",
              }),
            ),
          ),
      )
      .children(
        actions
          .filter((a) => a.reason !== null)
          .map((a) =>
            div()
              .id(`project-action-reason-${a.id}`)
              .text_size(11)
              .text_color(t.muted)
              .child(a.reason ?? ""),
          ),
      );
  }

  /** Description and repository; before the first read a failure stands in their place.
   *  @param {import("../detail.js").Part} part @param {(e: any, cx: any) => void} retry @returns {any[]} */
  facts(part, retry) {
    const t = tokens();
    const muted = (/** @type {string} */ text) => div().text_color(t.muted).child(text);
    const failure = classify(part.error);
    const out = failure ? [div().id("project-failure").child(failureView(failure, retry))] : [];
    const p = /** @type {import("../model.js").ProjectDetail | null} */ (part.data);
    if (failure && !p) return out;
    const noText = missing(p, "description");
    const noRepository = missing(p, "repository");
    out.push(
      this.section("project-description", "Description", [
        noText ? muted(noText) : div().child(p?.description ?? ""),
      ]),
      this.section(
        "project-repository",
        "Repository",
        noRepository
          ? [muted(noRepository)]
          : [mono(p?.repository?.url ?? ""), muted(`Default branch: ${p?.repository?.branch}`)],
      ),
    );
    return out;
  }

  /** An environment; its address is a link only when it can be opened.
   *  @param {import("../model.js").Environment} e */
  environment(e) {
    const t = tokens();
    const url = e.url;
    const link = canOpen(url);
    return h_flex()
      .id(`environment-${e.uuid}`)
      .min_w(0)
      .gap(8)
      .flex_wrap()
      .child(
        div()
          .text_color(link ? t.accent : t.foreground)
          .child(e.name),
      )
      .children(environmentFacts(e).map((v) => div().text_size(11).text_color(t.muted).child(v)))
      .when(Boolean(url), (el) => el.child(mono(url ?? "", 11).text_color(t.muted)))
      .when(link, (el) =>
        el
          .cursor_pointer()
          .hover((s) => s.bg(t.hover))
          .on_click(() => openUrl(url ?? "")),
      );
  }

  /** @param {import("../detail.js").Part} part @param {(e: any, cx: any) => void} retry */
  environments(part, retry) {
    const t = tokens();
    const failure = classify(part.error);
    const rows = /** @type {import("../model.js").Environment[]} */ (part.data ?? []);
    /** @type {any[]} */
    const children = failure ? [failureView(failure, retry)] : [];
    if (rows.length) children.push(...rows.map((e) => this.environment(e)));
    else if (!failure)
      children.push(
        div()
          .text_color(t.muted)
          .child(part.data ? NO_ENVIRONMENT : LOADING),
      );
    return this.section("project-environments", "Environments", children);
  }

  render() {
    const t = tokens();
    const uuid = selectedProject();
    const root = v_flex()
      .id("project-panel")
      .size_full()
      .min_h(0)
      .bg(t.surface)
      .font_family(UI_FONT)
      .text_size(12)
      .text_color(t.foreground)
      .track_focus(this.handle)
      .on_mouse_down("left", () => this.handle.focus())
      .on_key_down((e, cx) => {
        if (e.keystroke !== "r" || !uuid) return;
        this.refresh(uuid, cx);
        cx.stop_propagation();
      });
    if (!uuid) return root.child(loading("No project selected"));
    const { project, environments } = this.details.get(uuid);
    const retry = (/** @type {any} */ _e, /** @type {any} */ cx) => this.load(uuid, cx);
    return root.child(
      v_flex()
        .id("project-scroll")
        .flex_1()
        .min_h(0)
        .overflow_y_scrollbar()
        .p(12)
        // One column of its own height: children of the scrolling flex would shrink instead.
        .child(
          v_flex()
            .id("project-content")
            .flex_none()
            .gap(14)
            .child(this.header(project.data ?? projectOf(uuid), uuid))
            .children(this.facts(project, retry))
            .child(this.environments(environments, retry))
            .children(related("projects", uuid, this.views)),
        ),
    );
  }
}
