// ticket/view/tree-rows: the two kinds of row the tree draws. A project has its tile, its name with the
// arrow that folds, its badge and, where the tree says so, a + for a new ticket in it; a ticket its
// identifier with a dot, and its title below.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { projectRow } from "../../project/presenter/tile.js";
import { runDot } from "../../ui/components/dot.js";
import { mono } from "../../ui/components/text.js";
import { icons, own, radius, row, space, tokens, type } from "../../ui/theme.js";
import { needsYou } from "../needs.js";

/** The tile's side; a ticket's text begins where the tile ends. */
const TILE = 28;

/**
 * @typedef {(e: any, cx: import("gpui-kit").Context) => void} Press
 * @typedef {{ on: boolean, press: Press }} Line on: whether the keys are on it
 */

/** What both kinds share. @param {string} id @param {Line} o */
function line(id, { on, press }) {
  const t = tokens();
  return h_flex()
    .id(id)
    .flex_none()
    .min_w(0)
    .rounded(radius.sm)
    .cursor_pointer()
    .selected(on)
    .when(on, (el) => el.bg(t.selected))
    .hover((s) => (on ? s : s.bg(t.hover)))
    .on_click(press);
}

/** A press that the row below does not hear. @param {Press} press @returns {Press} */
const onlyHere = (press) => (e, cx) => {
  cx.stop_propagation();
  press(e, cx);
};

/** @param {NonNullable<ReturnType<typeof projectRow>["badge"]>} b */
function badge(b) {
  const t = tokens();
  const part = () => h_flex().gap(space.inline_xs).items_center();
  return h_flex()
    .flex_none()
    .h(22)
    .px(space.inline)
    .gap(space.inline_sm)
    .items_center()
    .rounded_full()
    .border(1)
    .border_color(t.border)
    .bg(t.surface)
    .map(type.badge)
    .text_color(t.muted)
    .child(part().child(svg(icons.stub).size(12).text_color(t.muted)).child(b.open))
    .children(
      b.running
        ? [
            div().w(1).h(10).bg(t.border),
            part()
              .text_color(t.foreground)
              .child(div().size(6).rounded_full().bg(own().run_running))
              .child(b.running),
          ]
        : [],
    );
}

/**
 * @param {import("../presenter/tree.js").ProjectRow} r
 * @param {Line & { fold: Press, hover: (over: boolean, cx: import("gpui-kit").Context) => void,
 *   create: Press | null }} o create: what its + does; null without one
 */
export function projectLine(r, o) {
  const t = tokens();
  const shown = projectRow(r);
  return line(`project-${r.uuid}`, o)
    .h(row.bar)
    .px(space.inline_xs)
    .gap(space.inline_xs)
    .items_center()
    .tooltip([r.name, r.workspace].filter(Boolean).join(" · "))
    .on_hover(o.hover)
    .child(
      h_flex()
        .flex_1()
        .min_w(0)
        .gap(space.inline)
        .items_center()
        .child(
          h_flex()
            .size(TILE)
            .flex_none()
            .items_center()
            .justify_center()
            .rounded(radius.sm)
            .border(1)
            .border_color(t.border)
            .bg(t.raised)
            .map(type.badge)
            .text_color(t.muted)
            .child(shown.initials),
        )
        .child(
          h_flex()
            .flex_1()
            .min_w(0)
            .items_center()
            .child(div().min_w(0).truncate().map(type.body_strong).child(r.name))
            .child(
              h_flex()
                .id(`fold-${r.uuid}`)
                .flex_none()
                .h(row.bar)
                .pl(space.inline_xs)
                .items_center()
                .accessibility_label(`${r.unfolded ? "Fold" : "Unfold"} ${r.name}`)
                .on_click(onlyHere(o.fold))
                .child(
                  svg(r.unfolded ? icons.down : icons.right)
                    .size(12)
                    .text_color(t.muted),
                ),
            ),
        )
        .children(shown.badge ? [badge(shown.badge)] : []),
    )
    .children(
      o.create
        ? [
            h_flex()
              .id(`new-${r.uuid}`)
              .size(22)
              .flex_none()
              .items_center()
              .justify_center()
              .rounded(radius.xs)
              .hover((s) => s.bg(t.hover))
              .tooltip(`New ticket in ${r.name}`)
              .accessibility_label(`New ticket in ${r.name}`)
              .on_click(onlyHere(o.create))
              .child(svg(icons.plus).size(14).text_color(t.muted)),
          ]
        : [],
    );
}

/** @param {import("../presenter/tree.js").TicketRow} r @param {Line} o */
export function ticketLine(r, o) {
  const t = tokens();
  const needs = needsYou(r.id, r.uuid);
  return line(`row-${r.id}`, o)
    .p(space.inline)
    .gap(space.inline_xs)
    .child(div().w(TILE).flex_none())
    .child(
      v_flex()
        .flex_1()
        .min_w(0)
        .gap(space.inline_xs)
        .child(
          h_flex()
            .h(16)
            .gap(space.inline)
            .items_center()
            .justify_between()
            .child(mono(r.id).flex_none().text_color(t.muted))
            .children(
              needs
                ? [runDot("attention", { title: needs.text })]
                : r.running
                  ? [runDot("running", { title: "Run running" })]
                  : [],
            ),
        )
        .child(div().min_w(0).truncate().child(r.title)),
    );
}
