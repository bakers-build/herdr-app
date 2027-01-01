// ui/components/property: the rows of a tab Properties: a label and its value beside it, parted by
// headings. A value with `onClick` opens something; what it says below it is a save's outcome or a hint.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { radius, row, space, tokens, type } from "../theme.js";

/** One of a row's values in a small frame, such as a label. @param {string} text */
export const chip = (text) =>
  h_flex()
    .h(22)
    .px(space.inline)
    .flex_none()
    .items_center()
    .rounded_full()
    .border(1)
    .border_color(tokens().border)
    .bg(tokens().raised)
    .map(type.badge)
    .child(text);

/** Something said beside or below a value. @param {string} text */
export const aside = (text) =>
  div().flex_none().map(type.label).text_color(tokens().muted).child(text);

/** A part's heading. @param {string} title */
export const part = (title) =>
  div()
    .id(`part-${title.toLowerCase()}`)
    .px(space.inline)
    .pt(space.group)
    .pb(space.inline_xs)
    .map(type.item_title)
    .child(title);

/** The rows below each other. @param {string} id @param {any[]} rows */
export const propertyList = (id, rows) =>
  v_flex().id(id).flex_none().gap(space.inline_xs).children(rows);

/**
 * @param {string} id @param {string} label @param {any[]} value what stands beside the label
 * @param {{ muted?: boolean, tooltip?: string | null, onClick?: (() => void) | null, below?: any[] }} [o]
 */
export function property(id, label, value, o = {}) {
  const t = tokens();
  const shown = h_flex()
    .id(`value-${id}`)
    .min_w(0)
    .gap(space.inline)
    .flex_wrap()
    .items_center()
    .when(Boolean(o.muted), (el) => el.text_color(t.muted))
    .when(Boolean(o.tooltip), (el) => el.tooltip(o.tooltip ?? ""))
    .when(Boolean(o.onClick), (el) => el.cursor_pointer().on_click(() => o.onClick?.()))
    .children(value);
  return h_flex()
    .id(`prop-${id}`)
    .w_full()
    .min_w(0)
    .min_h(row.bar_sm)
    .px(space.inline)
    .py(space.inline_xs)
    .gap(space.inline)
    .items_center()
    .rounded(radius.sm)
    .when(Boolean(o.onClick), (el) => el.hover((s) => s.bg(t.hover)))
    .child(div().w(104).flex_none().map(type.label).text_color(t.muted).child(label))
    .child(
      v_flex()
        .flex_1()
        .min_w(0)
        .gap(space.hair)
        .child(shown)
        .children(o.below ?? []),
    );
}
