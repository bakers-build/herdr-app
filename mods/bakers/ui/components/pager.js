// ui/components/pager: the row below a list that loads the next page.
import { h_flex } from "gpui-base";
import { space, tokens, type } from "../theme.js";

/** @param {string} label @param {(e: any, cx: any) => void} onMore */
export function pager(label, onMore) {
  const t = tokens();
  return h_flex()
    .id("show-more")
    .px(space.stack)
    .py(space.inline)
    .border_t(1)
    .border_color(t.border)
    .map(type.body)
    .text_color(t.accent)
    .cursor_pointer()
    .hover((s) => s.bg(t.hover))
    .on_click(onMore)
    .child(label);
}
