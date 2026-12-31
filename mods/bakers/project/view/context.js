// project/view/context (route project.context, the block project-overview): the open project (shared
// bakers.project) above its main thread. A header with its name, key and workspace, Open on the web and
// what other modules let one do with a project (project.action), and the control that folds the rest
// away (bakers.overviewFolded); below it the description. The rest of the project stands in the tab
// Properties (view/properties.js). This view has the project read (project/detail.js), only while it is
// in front: a project just selected, one opened again (bakers.projectAt), and on R.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { layout, run, shared } from "herdr";
import { perform } from "../../core/actions.js";
import { front } from "../../core/front.js";
import { findNode } from "../../core/herdr.js";
import { all } from "../../core/registry.js";
import { follow, share, signal } from "../../core/signal.js";
import { button } from "../../ui/components/button.js";
import { loading } from "../../ui/components/state.js";
import { mono } from "../../ui/components/text.js";
import { keyboardTaker } from "../../ui/keyboard.js";
import { openUrl } from "../../ui/open-url.js";
import { icons, radius, row, space, tokens, type } from "../../ui/theme.js";
import { getDetails, loadProject, refreshProject } from "../detail.js";
import { missing, NO_ADDRESS } from "../presenter/detail.js";
import { webUrl } from "../repository.js";
import { loadChoices, projectOf, selectedProject } from "../state.js";
import { fact, projectFailure } from "./fact.js";

const CHECK_MS = 300;
/** The layout block of this view: never rename it. */
const BLOCK = "project-overview";
/** The header's height, all that is left of a folded overview. */
const HEADER = row.header;
/** For this long after folding layout() may still tell the size before it. */
const LAG_MS = 2000;

const folded = () => shared("bakers.overviewFolded") === true;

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
  /** @type {string | null} what the last read was for: project and when it was opened */
  key = null;
  /** @type {string | null} what the other modules' buttons last said, to redraw only on a change */
  seen = null;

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
  }

  /** @param {import("gpui-kit").Context} cx */
  check(cx) {
    if (getDetails().expire()) signal();
    const uuid = selectedProject();
    if (!uuid || front() !== "project") return;
    this.takeKeyboard(this.handle);
    this.followSize(cx);
    const seen = JSON.stringify(actionsOf(uuid));
    if (seen !== this.seen) {
      this.seen = seen;
      cx.notify();
    }
    const key = `${uuid}|${shared("bakers.projectAt") ?? ""}`;
    if (key === this.key) return;
    this.key = key;
    cx.spawn(() => loadProject(uuid));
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

  /** One line: all there is while the overview is folded.
   *  @param {import("../model.js").Project | null} p @param {string} uuid */
  header(p, uuid) {
    const t = tokens();
    const url = p ? webUrl(p) : null;
    const isFolded = folded();
    const small = { h: row.control_sm };
    return h_flex()
      .id("project-header")
      .flex_none()
      .h(HEADER)
      .min_w(0)
      .px(space.stack)
      .gap(space.inline)
      .items_center()
      .child(
        div()
          .id("project-fold")
          .flex_none()
          .size(24)
          .flex()
          .items_center()
          .justify_center()
          .rounded(radius.sm)
          .cursor_pointer()
          .hover((s) => s.bg(t.hover))
          .tooltip(isFolded ? "Show the description" : "Fold the description")
          .accessibility_label(isFolded ? "Show the description" : "Fold the description")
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
          .map(type.page_title)
          .child(p?.name ?? "Project"),
      )
      .when(Boolean(p?.key), (el) =>
        el.child(
          mono(p?.key ?? "")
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
          .map(type.meta)
          .text_color(t.muted)
          .child(a.reason ?? ""),
      );
  }

  render() {
    const t = tokens();
    const uuid = selectedProject();
    const root = v_flex()
      .id("project-panel")
      .size_full()
      .min_h(0)
      .bg(t.surface)
      .border_b(1) // the main thread's terminal below draws none
      .border_color(t.border)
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
    const { project } = getDetails().get(uuid);
    const failure = projectFailure(project, uuid);
    root.child(this.header(project.data ?? projectOf(uuid), uuid));
    if (folded()) return root;
    return root.child(
      v_flex()
        .id("project-scroll")
        .flex_1()
        .min_h(0)
        .overflow_y_scrollbar()
        .px(space.stack)
        .pb(space.stack)
        // One column of its own height: children of the scrolling flex would shrink instead.
        .child(
          v_flex()
            .id("project-content")
            .flex_none()
            .gap(space.stack)
            .children(this.reasons(uuid))
            .children(failure ? [failure] : [])
            .children(
              failure && !project.data
                ? []
                : [
                    fact("description", "Description", missing(project.data, "description"), () => [
                      div().child(project.data.description),
                    ]),
                  ],
            ),
        ),
    );
  }
}
