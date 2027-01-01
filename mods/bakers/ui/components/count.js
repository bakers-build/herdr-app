// ui/components/count: a number in a small pill, such as how many comments a tab has.
import { div } from "gpui-kit";
import { space, tokens, type } from "../theme.js";

/** @param {number | string} n */
export function count(n) {
  const t = tokens();
  return div()
    .flex()
    .flex_none()
    .items_center()
    .justify_center()
    .h(18)
    .min_w(18)
    .px(space.badge)
    .rounded_full()
    .border(1)
    .border_color(t.border)
    .bg(t.surface)
    .map(type.badge)
    .text_color(t.muted)
    .child(String(n));
}
