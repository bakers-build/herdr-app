// ui/components/property: the rows of a tab Properties: a label and its value beside it, parted by
// headings. How a value looks says what can be done with it: a frame with an arrow is chosen from a list, a
// frame without one is typed in, chips with a round + take more of their kind, and what has no frame is only
// read. What stands below it is a save's outcome or a hint.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { icons, radius, row, space, tokens, type } from "../theme.js";

/** @typedef {"select" | "typed" | "chips" | "plain"} Look */

/** One of a row's values in a small frame, such as a label, at most as wide as the column.
 *  @param {string} text */
export const chip = (text) =>
  h_flex()
    .id(`chip-${text}`)
    .h(22)
    .max_w_full()
    .min_w(0)
    .px(space.inline)
    .items_center()
    .rounded_full()
    .border(1)
    .border_color(tokens().border)
    .bg(tokens().raised)
    .map(type.badge)
    .tooltip(text)
    .child(div().min_w(0).truncate().child(text));

/** Something said beside or below a value. @param {string} text */
export const aside = (text) =>
  div().flex_none().map(type.label).text_color(tokens().muted).child(text);

/** A part's heading. @param {string} title */
export const part = (title) =>
  div()
    .id(`part-${title.toLowerCase()}`)
    .flex_none()
    .px(space.inline)
    .pt(space.group)
    .pb(space.inline_xs)
    .map(type.item_title)
    .child(title);

/** The round + after a row's values. @param {string} id @param {string} text @param {() => void} press */
function plus(id, text, press) {
  const t = tokens();
  return h_flex()
    .id(`add-${id}`)
    .size(22)
    .flex_none()
    .items_center()
    .justify_center()
    .rounded_full()
    .border(1)
    .border_color(t.border)
    .bg(t.surface)
    .text_color(t.muted)
    .cursor_pointer()
    .hover((s) => s.bg(t.hover))
    .tooltip(text)
    .accessibility_label(text)
    .on_click(() => press())
    .child(svg(icons.plus).size(12));
}

/** A value that can be changed: in a frame, on one line. @param {string} id @param {any[]} value
 *  @param {{ look: Look, onClick?: (() => void) | null }} o */
function framed(id, value, { look, onClick }) {
  const t = tokens();
  return h_flex()
    .id(`value-${id}`)
    .w_full()
    .min_w(0)
    .h(row.control)
    .px(space.inline)
    .gap(space.inline)
    .items_center()
    .rounded(radius.sm)
    .border(1)
    .border_color(t.border)
    .bg(t.surface)
    .when(Boolean(onClick), (el) =>
      el
        .cursor_pointer()
        .hover((s) => s.bg(t.hover))
        .on_click(() => onClick?.()),
    )
    .child(
      h_flex()
        .flex_1()
        .min_w(0)
        .gap(space.inline)
        .items_center()
        .overflow_hidden()
        .children(
          value.map((v) => (typeof v === "string" ? div().min_w(0).truncate().child(v) : v)),
        ),
    )
    .children(
      look === "select"
        ? [div().id(`open-${id}`).flex_none().text_color(t.muted).child(svg(icons.down).size(13))]
        : [],
    );
}

/** A value without a frame; what is only read begins where a framed value does. @param {string} id
 *  @param {any[]} value @param {{ look: Look }} o */
const bare = (id, value, { look }) =>
  h_flex()
    .id(`value-${id}`)
    .min_w(0)
    .when(look === "plain", (el) =>
      // as wide as a frame's border and side
      el.border_l(1).border_color(tokens().surface).pl(space.inline),
    )
    .gap(space.inline)
    .flex_wrap()
    .items_center()
    .children(value);

/**
 * @param {string} id @param {string} label @param {any[]} value what stands beside the label
 * @param {{ look?: Look, muted?: boolean, tooltip?: string | null, onClick?: (() => void) | null,
 *   onAdd?: (() => void) | null, addLabel?: string, on?: boolean, below?: any[] }} [o] onAdd: what the
 *   round + does, in the words of addLabel; on: the keyboard is on it
 */
export function property(id, label, value, o = {}) {
  const t = tokens();
  const { look = "plain", onAdd } = o;
  const all = onAdd ? [...value, plus(id, o.addLabel ?? "Add", onAdd)] : value;
  const shown =
    look === "select" || look === "typed"
      ? framed(id, all, { look, onClick: o.onClick })
      : bare(id, all, { look });
  return h_flex()
    .id(`prop-${id}`)
    .flex_none()
    .w_full()
    .min_w(0)
    .min_h(row.bar_sm)
    .px(space.inline)
    .py(look === "select" || look === "typed" ? space.hair : space.inline_xs)
    .gap(space.inline)
    .items_center()
    .rounded(radius.sm)
    .when(Boolean(o.on), (el) => el.bg(t.selected))
    .child(div().w(104).flex_none().map(type.label).text_color(t.muted).child(label))
    .child(
      v_flex()
        .flex_1()
        .min_w(0)
        .gap(space.hair)
        .child(
          shown
            .when(Boolean(o.muted), (el) => el.text_color(t.muted))
            .when(Boolean(o.tooltip), (el) => el.tooltip(o.tooltip ?? "")),
        )
        .children(o.below ?? []),
    );
}
