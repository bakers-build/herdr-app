// project/view/context (route project.context, the block project-overview): the overview of the open
// project (shared bakers.project) above its main thread, read only but for the lists that act. A
// header with its name, key and workspace, Open on the web and what other modules let one do with a
// project (project.action), and the control that folds the overview to that header
// (bakers.overviewFolded). Below, in one scroll: description, repository and environments, which it
// reads (project/detail.js), then the lists other modules add to a project (manage.related of
// "projects"), some drawn by a view of their own. It reads only while it is in front: a project just
// selected, one opened again (bakers.projectAt), and on R. Each part fails on its own.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { layout, run, shared } from "herdr";
import { perform } from "../../core/actions.js";
import { classify } from "../../core/errors.js";
import { front } from "../../core/front.js";
import { findNode } from "../../core/herdr.js";
import { all } from "../../core/registry.js";
import { viewOf } from "../../core/router.js";
import { follow, share } from "../../core/signal.js";
import { button } from "../../ui/components/button.js";
import { related } from "../../ui/components/related.js";
import { failureView, loading } from "../../ui/components/state.js";
import { heading, mono } from "../../ui/components/text.js";
import { keyboardTaker } from "../../ui/keyboard.js";
import { canOpen, openUrl } from "../../ui/open-url.js";
import { icons, tokens, UI_FONT } from "../../ui/theme.js";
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
/** The layout block of this view: never rename it. */
const BLOCK = "project-overview";
/** The header's height, all that is left of a folded overview. */
const HEADER = 48;
/** For this long after folding layout() may still tell the size before it. */
const LAG_MS = 2000;

const folded = () => shared("bakers.overviewFolded") === true;

/** The lists other modules add to a project. */
const contributed = () => all("manage.related").filter((r) => r.of === "projects");
/** What other modules let one do with it now: a button each, off with a reason.
 *  @param {string} uuid @returns {{ id: string, label: string, action: any[], reason: string | null }[]} */
const actionsOf = (uuid) =>
  all("project.action").map(({ id, label, of }) => ({ id, label, ...of(uuid) }));

export default class ProjectPanel {
  /** @type {import("gpui-kit").FocusHandle} init sets it */
  handle = /** @type {any} */ (null);
  takeKeyboard = keyboardTaker("detail");
  /** When it was folded here. */
  foldedAt = Number.NEGATIVE_INFINITY;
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
    if (!uuid || front() !== "project") return;
    this.takeKeyboard(this.handle);
    this.followSize(cx);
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

  /** @param {boolean} on */
  fold(on) {
    share("bakers.overviewFolded", on);
    this.foldedAt = Date.now();
    run("layout.resize", { id: BLOCK, ...(on ? { px: HEADER } : { weight: 1 }) });
  }

  /** A folded overview that has another size again (the divider was dragged, the layout installed
   *  anew) is not folded any more: it would stand empty. @param {import("gpui-kit").Context} cx */
  followSize(cx) {
    if (!folded() || Date.now() - this.foldedAt < LAG_MS) return;
    const block = findNode(layout(), BLOCK);
    if (!block || block.size?.px === HEADER) return;
    share("bakers.overviewFolded", false);
    cx.notify();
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

  /** One line: all there is while the overview is folded.
   *  @param {import("../model.js").Project | null} p @param {string} uuid */
  header(p, uuid) {
    const t = tokens();
    const url = p ? webUrl(p) : null;
    const isFolded = folded();
    const small = { h: 24, size: 12 };
    return h_flex()
      .id("project-header")
      .flex_none()
      .h(HEADER)
      .min_w(0)
      .px(12)
      .gap(8)
      .items_center()
      .child(
        div()
          .id("project-fold")
          .flex_none()
          .size(24)
          .flex()
          .items_center()
          .justify_center()
          .rounded(6)
          .cursor_pointer()
          .hover((s) => s.bg(t.hover))
          .tooltip(isFolded ? "Show the overview" : "Fold the overview")
          .accessibility_label(isFolded ? "Show the overview" : "Fold the overview")
          .on_click((_e, cx) => {
            this.fold(!isFolded);
            cx.notify();
          })
          .child(
            svg(isFolded ? icons.right : icons.down)
              .size(10)
              .text_color(t.muted),
          ),
      )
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
      )
      .child(div().flex_1())
      .child(
        button("project-web", "Open on the web", () => openUrl(url ?? ""), {
          ...small,
          disabled: url === null,
          reason: NO_ADDRESS,
        }),
      )
      .children(
        actionsOf(uuid).map((a) =>
          button(`project-action-${a.id}`, a.label, () => void perform(a.action), {
            ...small,
            disabled: a.reason !== null,
            reason: a.reason ?? "",
          }),
        ),
      );
  }

  /** Why a button of the header is off. @param {string} uuid */
  reasons(uuid) {
    const t = tokens();
    return actionsOf(uuid)
      .filter((a) => a.reason !== null)
      .map((a) =>
        div()
          .id(`project-action-reason-${a.id}`)
          .text_size(11)
          .text_color(t.muted)
          .child(a.reason ?? ""),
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
    root.child(this.header(project.data ?? projectOf(uuid), uuid));
    if (folded()) return root;
    return root.child(
      v_flex()
        .id("project-scroll")
        .flex_1()
        .min_h(0)
        .overflow_y_scrollbar()
        .px(12)
        .pb(12)
        // One column of its own height: children of the scrolling flex would shrink instead.
        .child(
          v_flex()
            .id("project-content")
            .flex_none()
            .gap(14)
            .children(this.reasons(uuid))
            .children(this.facts(project, retry))
            .child(this.environments(environments, retry))
            .children(related("projects", uuid, this.views)),
        ),
    );
  }
}
