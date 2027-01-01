// runner/view/spaces (route runner.spaces, a dialog; props.of, props.id): the runners of a project or
// of a ticket, each with its machine and folder and the Herdr space there: Open makes one, Show leads
// to it. Who has rows contributes them as spaces.of, by kind: { title(id), rows(id), empty(id),
// controls, read?(id, first), failed?(id), opening?(id) }; with `controls` a row also starts, stops and
// sets up its runner (view/project.js); read has the object read when what is known of it is old: when
// the modal opens (first), then after every change; failed says why it could not be; opening comes
// before a space is shown or made.
// Nothing here closes a space.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { closeOverlay, props } from "herdr";
import { perform } from "../../core/actions.js";
import { get } from "../../core/registry.js";
import { finishing, follow, poll } from "../../core/signal.js";
import { button } from "../../ui/components/button.js";
import { dot } from "../../ui/components/dot.js";
import { mono } from "../../ui/components/text.js";
import { claimLater } from "../../ui/keyboard.js";
import { radius, row, space, tokens, type } from "../../ui/theme.js";
import { spaceOf, whyBusy } from "../operations/space.js";
import { runnerStatus } from "../presenter/detail.js";
import { whyUnread } from "../presenter/spaces.js";
import { getRunners } from "../store.js";
import ProjectRunners from "./project.js";

/** @typedef {import("../presenter/spaces.js").SpaceRow} SpaceRow */

/** Higher than this the rows scroll. */
const ROWS_MAX_H = 520;

export default class Spaces {
  /** @type {import("gpui-kit").FocusHandle} init sets it */
  handle = /** @type {any} */ (null);
  /** @type {any} what spaces.of has of this kind */
  def = null;
  of = "";
  id = "";
  /** Its own id. @type {string | undefined} */
  overlay = undefined;
  closed = false;
  runners = new ProjectRunners();

  /** @param {unknown} _props @param {import("gpui-kit").AsyncContext} cx */
  init(_props, cx) {
    const p = props();
    this.of = p?.of;
    this.id = p?.id;
    this.overlay = p?.overlay;
    this.def = get("spaces.of", this.of);
    this.handle = cx.focus_handle();
    this.handle.focus();
    claimLater(cx, () => {
      if (!this.closed) this.handle.focus();
    });
    this.def?.read?.(this.id, true);
    // a Refresh makes what was read old
    follow(cx, () => this.def?.read?.(this.id, false));
    // Herdr tells no change of its spaces and machines, nor of a runner's start or stop to a dialog.
    poll(cx, () => {
      const rows = this.rows();
      if (!rows.length) return this.def?.empty(this.id);
      return [
        whyUnread(),
        ...rows.map((r) => [
          r,
          spaceOf(r)?.id,
          whyBusy(r),
          this.def.controls && runnerStatus(r.runner),
        ]),
      ];
    });
  }

  /** @returns {SpaceRow[]} */
  rows() {
    return this.def?.rows(this.id) ?? [];
  }

  close() {
    this.closed = true;
    closeOverlay(/** @type {string} */ (this.overlay));
  }

  /** Opens or shows the row's space; the modal must not lie over it. Its folder is asked for first,
   *  which outlives the modal. @param {SpaceRow} row @param {any} cx */
  show(row, cx) {
    const { def, id } = this;
    void finishing(cx, () => perform(["space.show", row, () => def.opening?.(id)]));
    this.close();
  }

  /** The runner's name and state, without its controls. @param {SpaceRow} r */
  name(r) {
    return h_flex()
      .min_w(0)
      .gap(space.inline_xs)
      .items_center()
      .child(dot(r.online ? "working" : "muted", !r.online))
      .child(div().min_w(0).truncate().child(r.label))
      .child(
        div()
          .flex_none()
          .map(type.meta)
          .text_color(tokens().muted)
          .child(r.online ? "online" : "offline"),
      );
  }

  /** @param {SpaceRow} r */
  row(r) {
    const t = tokens();
    const small = (/** @type {string} */ text) =>
      div().map(type.meta).text_color(t.muted).child(text);
    const runner = this.def.controls ? getRunners().runner(r.runner) : null;
    const there = spaceOf(r) !== null;
    const reason = r.reason ?? whyBusy(r);
    const off = !there && reason !== null;
    return v_flex()
      .id(`space-${r.runner}`)
      .gap(space.inline_xs)
      .py(space.inline)
      .border_t(1)
      .border_color(t.border)
      .child(runner ? this.runners.runner(runner) : this.name(r))
      .children(r.owner ? [small(`of ${r.owner}`)] : [])
      .child(
        h_flex()
          .min_w(0)
          .gap(space.inline)
          .items_center()
          .child(
            v_flex()
              .flex_1()
              .min_w(0)
              .child(div().child(r.machine))
              .children(r.folder ? [mono(r.folder).min_w(0).truncate().text_color(t.muted)] : []),
          )
          .child(
            button(
              `space-${r.runner}-${there ? "show" : "open"}`,
              there ? "Show" : "Open",
              (_e, cx) => this.show(r, cx),
              { h: row.control_sm, ...(off ? { disabled: true, reason: reason ?? "" } : {}) },
            ),
          ),
      )
      .children(off ? [small(reason ?? "")] : []);
  }

  /** @param {SpaceRow[]} rows */
  body(rows) {
    if (rows.length) {
      const failed = [getRunners().error ? whyUnread() : null, this.def.failed?.(this.id)];
      return v_flex()
        .gap(space.inline)
        .children(
          failed
            .filter(Boolean)
            .map((why) => div().map(type.meta).text_color(tokens().blocked).child(why)),
        )
        .child(
          v_flex()
            .id("spaces-rows")
            .max_h(ROWS_MAX_H)
            .overflow_y_scroll()
            .children(rows.map((r) => this.row(r))),
        );
    }
    return div()
      .text_color(tokens().muted)
      .child(this.def ? this.def.empty(this.id) : `bakers: no spaces of ${this.of}`);
  }

  render() {
    const t = tokens();
    this.runners.settle();
    return v_flex()
      .id("spaces")
      .w_full()
      .p(space.block)
      .gap(space.stack)
      .bg(t.popover)
      .rounded(radius.sm) // as its frame
      .map(type.body)
      .text_color(t.foreground)
      .track_focus(this.handle)
      .on_mouse_down("left", () => this.handle.focus())
      .on_key_down((e, cx) => {
        if (e.keystroke !== "escape") return;
        this.close();
        cx.stop_propagation();
      })
      .child(
        h_flex()
          .gap(space.inline)
          .items_center()
          .child(
            div()
              .flex_1()
              .min_w(0)
              .truncate()
              .map(type.section_title)
              .child(`Spaces: ${this.def?.title(this.id) ?? this.of}`),
          )
          .child(button("spaces-close", "Close", () => this.close(), { h: row.control_sm })),
      )
      .child(this.body(this.rows()));
  }
}
