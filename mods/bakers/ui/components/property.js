// ui/components/property: the rows of a tab Properties: a label and its value beside it, parted by
// headings. How a value looks says what can be done with it: a frame with an arrow is chosen from a list, a
// frame without one is typed in, chips with a round + take more of their kind, and what has no frame is only
// read. What stands below it is a save's outcome or a hint.
import { div, svg } from "gpui-kit";
import { h_flex, Input, v_flex } from "gpui-base";
import { pill } from "./pill.js";
import { plainMono } from "./text.js";
import { icons, radius, row, space, tokens, type } from "../theme.js";

/** @typedef {"select" | "typed" | "chips" | "plain"} Look */
/** @typedef {{ input: import("gpui-base").InputState, editing: boolean, focus: () => void }} Typed */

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

/** Another object among a row's values, on a line of its own: what names it, its title, cut where the line ends, and
 *  its state. One without a name cannot be opened.
 *  @param {{ id: string, name: string | null, title: string, state: string | null, muted: boolean, on: boolean,
 *   onClick: (() => void) | null }} o on: the keyboard is on it */
export function relatedLine({ id, name, title, state, muted, on, onClick }) {
  const t = tokens();
  return h_flex()
    .id(`related-${id}`)
    .w_full()
    .min_w(0)
    .min_h(row.control)
    .border_l(1) // its text stands where a framed value's does
    .border_color(t.surface)
    .px(space.inline)
    .gap(space.inline)
    .items_center()
    .rounded(radius.sm)
    .when(muted || !name, (el) => el.text_color(t.muted))
    .when(on, (el) => el.bg(t.selected))
    .when(Boolean(onClick), (el) =>
      el
        .cursor_pointer()
        .tooltip(title)
        .hover((s) => s.bg(t.hover))
        .on_click(() => onClick?.()),
    )
    .children(name ? [plainMono(name, { muted: true }).flex_none()] : [])
    .child(div().flex_1().min_w(0).truncate().child(title))
    .children(state ? [pill(state, { tone: state }).flex_none()] : []);
}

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

/** What can be changed stands in a frame. @param {string} id @param {boolean} [editing] */
function frame(id, editing = false) {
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
    .border_color(editing ? t.accent : t.border)
    .bg(t.surface);
}

/** A value typed in place: a press beside the text goes into it too. @param {string} id @param {Typed} typed */
const typedIn = (id, typed) =>
  frame(id, typed.editing)
    .cursor_text()
    .on_mouse_down("left", (_e, cx) => {
      cx.stop_propagation(); // the view around it would take the keyboard
      typed.focus();
    })
    .child(Input.new(typed.input).w_full());

/** A value chosen from a list: on one line. @param {string} id @param {any[]} value
 *  @param {() => void} onClick */
function chosen(id, value, onClick) {
  const t = tokens();
  return frame(id)
    .cursor_pointer()
    .hover((s) => s.bg(t.hover))
    .on_click(() => onClick())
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
    .child(div().id(`open-${id}`).flex_none().text_color(t.muted).child(svg(icons.down).size(13)));
}

/** A value without a frame; what is only read begins where a framed value does. @param {string} id
 *  @param {any[]} value @param {{ look: Look }} o */
const bare = (id, value, { look }) =>
  h_flex()
    .id(`value-${id}`)
    .min_w(0)
    .min_h(row.control)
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
 *   onAdd?: (() => void) | null, addLabel?: string, typed?: Typed | null, on?: boolean, below?: any[] }} [o]
 *   onAdd: what the round + does, in the words of addLabel; typed: the field of a value typed in place; on: the
 *   keyboard is on it
 */
export function property(id, label, value, o = {}) {
  const t = tokens();
  const { look = "plain", onAdd, onClick, typed } = o;
  const shown = typed
    ? typedIn(id, typed)
    : onClick
      ? chosen(id, value, onClick)
      : bare(id, onAdd ? [...value, plus(id, o.addLabel ?? "Add", onAdd)] : value, { look });
  return h_flex()
    .id(`prop-${id}`)
    .flex_none()
    .w_full()
    .min_w(0)
    .min_h(row.bar_sm)
    .px(space.inline)
    .py(space.hair)
    .gap(space.inline)
    .items_start() // the label beside the first line of a long value
    .rounded(radius.sm)
    .when(Boolean(o.on), (el) => el.bg(t.selected))
    .child(
      h_flex()
        .w(104)
        .min_h(row.control)
        .flex_none()
        .items_center()
        .map(type.label)
        .text_color(t.muted)
        .child(label),
    )
    .child(
      v_flex()
        .flex_1()
        .min_w(0)
        .gap(space.hair)
        .child(
          shown
            .when(Boolean(o.muted) && !typed, (el) => el.text_color(t.muted))
            .when(Boolean(o.tooltip), (el) => el.tooltip(o.tooltip ?? "")),
        )
        .children(o.below ?? []),
    );
}
