// ticket/components/project-row: a project in the tree: its tile, its name with the arrow that folds, its
// badge and, where the tree says so, a + for a new ticket in it.
import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { pressRow, TILE } from "../../ui/components/entry-row.js";
import { icons, own, radius, row, space, tokens, type } from "../../ui/theme.js";

/** @typedef {import("../../ui/components/entry-row.js").Press} Press */
/** @typedef {{ open: string, running: string | null }} Badge */
/** @typedef {{ on: boolean, text: string, press: Press }} Dot on: it is a filter that is on; text: what a
 *   click does */

/** A press that the row below does not hear. @param {Press} press @returns {Press} */
const onlyHere = (press) => (e, cx) => {
  cx.stop_propagation();
  press(e, cx);
};

/** How many tickets are open and, when there are, how many have an active run of the user: a button.
 *  @param {string} uuid @param {Badge} b @param {Dot} dot */
function badgeOf(uuid, { open, running }, dot) {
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
    .child(part().child(svg(icons.stub).size(12).text_color(t.muted)).child(open))
    .children(
      running
        ? [
            div().w(1).h(10).bg(t.border),
            part()
              .id(`mine-${uuid}`)
              // room for its ground, which moves nothing
              .px(space.inline_xs)
              .mx(-space.inline_xs)
              .h(18)
              .rounded_full()
              .cursor_pointer()
              .when(dot.on, (el) => el.bg(t.selected))
              .when(!dot.on, (el) => el.hover((s) => s.bg(t.hover)))
              .tooltip(dot.text)
              .accessibility_label(dot.text)
              .on_click(onlyHere(dot.press))
              .text_color(t.foreground)
              .child(div().size(6).rounded_full().bg(own().run_running))
              .child(running),
          ]
        : [],
    );
}

/** @param {string} initials */
function tile(initials) {
  const t = tokens();
  return h_flex()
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
    .child(initials);
}

/** @param {{ uuid: string, name: string, unfolded: boolean, onFold: Press }} o */
const arrow = ({ uuid, name, unfolded, onFold }) =>
  h_flex()
    .id(`fold-${uuid}`)
    .flex_none()
    .h(row.bar)
    .pl(space.inline_xs)
    .items_center()
    .accessibility_label(`${unfolded ? "Fold" : "Unfold"} ${name}`)
    .on_click(onlyHere(onFold))
    .child(
      svg(unfolded ? icons.down : icons.right)
        .size(12)
        .text_color(tokens().muted),
    );

/** @param {string} uuid */
const pin = (uuid) =>
  h_flex()
    .id(`pin-${uuid}`)
    .flex_none()
    .pl(space.inline_xs)
    .tooltip("Pinned")
    .accessibility_label("Pinned")
    .child(svg(icons.pinned).size(12).text_color(tokens().muted));

/** @param {string} uuid @param {string} name @param {Press} onCreate */
function plus(uuid, name, onCreate) {
  const t = tokens();
  return h_flex()
    .id(`new-${uuid}`)
    .size(22)
    .flex_none()
    .items_center()
    .justify_center()
    .rounded(radius.xs)
    .hover((s) => s.bg(t.hover))
    .tooltip(`New ticket in ${name}`)
    .accessibility_label(`New ticket in ${name}`)
    .on_click(onlyHere(onCreate))
    .child(svg(icons.plus).size(14).text_color(t.muted));
}

/**
 * @param {{ uuid: string, name: string, tooltip: string, initials: string, badge: Badge | null, dot: Dot,
 *   pinned: boolean, unfolded: boolean, first: boolean, on: boolean, press: Press, onFold: Press,
 *   onHover: (over: boolean, cx: import("gpui-kit").Context) => void, onCreate: Press | null }} o
 *   first: whether it is the list's first row; on: whether the keys are on it; onCreate: null without a +
 */
export function projectRow(o) {
  const { uuid, name, badge, first, onCreate } = o;
  return pressRow(`project-${uuid}`, o)
    .when(!first, (el) => el.mt(space.inline))
    .h(row.bar)
    .px(space.inline_xs)
    .gap(space.inline_xs)
    .items_center()
    .tooltip(o.tooltip)
    .on_hover(o.onHover)
    .child(
      h_flex()
        .flex_1()
        .min_w(0)
        .gap(space.inline)
        .items_center()
        .child(tile(o.initials))
        .child(
          h_flex()
            .flex_1()
            .min_w(0)
            .items_center()
            .child(div().min_w(0).truncate().map(type.item_title).child(name))
            .children(o.pinned ? [pin(uuid)] : [])
            .child(arrow(o)),
        )
        .children(badge ? [badgeOf(uuid, badge, o.dot)] : []),
    )
    .children(onCreate ? [plus(uuid, name, onCreate)] : []);
}
