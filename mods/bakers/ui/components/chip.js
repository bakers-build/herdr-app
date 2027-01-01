// ui/components/chip: the dashed chip, e.g. "API" for what the bakers API cannot deliver yet.
import { h_flex } from "gpui-base";
import { radius, row, space, tokens, type } from "../theme.js";

/** @param {string} [text] */
export function chip(text = "API") {
  const t = tokens();
  return h_flex()
    .flex_none()
    .h(row.tag)
    .px(space.inline_xs)
    .items_center()
    .rounded(radius.xs)
    .border(1)
    .border_dashed()
    .border_color(t.muted)
    .map(type.badge)
    .text_color(t.muted)
    .child(text);
}
