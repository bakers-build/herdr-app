import { h_flex } from "gpui-base";
import { radius, row, space, strong, tokens, type } from "../theme.js";
import { count } from "./count.js";

/** @typedef {{ id: string, label: string, count?: number, on: boolean, choose: () => void }} StripTab
 *  count: how many there are, in a badge; none for 0 */

/** @param {string} id @param {string} part the start of each tab's id @param {StripTab[]} tabs
 *  @param {{ focus?: import("gpui-kit").FocusHandle, onKey?: (e: any, cx: import("gpui-kit").Context) => void }} [o]
 *  for a strip that can have the keyboard */
export function tabStrip(id, part, tabs, { focus, onKey } = {}) {
  const t = tokens();
  return h_flex()
    .id(id)
    .size_full()
    .min_w(0)
    .px(space.inline)
    .gap(space.inline_xs)
    .items_center()
    .overflow_x_scrollbar()
    .map(type.label)
    .bg(t.chrome)
    .border_b(1)
    .border_color(t.border)
    .when(Boolean(focus), (el) =>
      el.track_focus(/** @type {import("gpui-kit").FocusHandle} */ (focus)),
    )
    .when(Boolean(onKey), (el) => el.on_key_down((e, cx) => onKey?.(e, cx)))
    .children(
      tabs.map((tab) =>
        h_flex()
          .id(`${part}-${tab.id}`)
          .h(row.control_sm)
          .pl(space.inline)
          .pr(tab.count ? space.inline_xs : space.inline)
          .gap(space.inline_sm)
          .flex_none()
          .items_center()
          .rounded(radius.sm)
          .cursor_pointer()
          .text_color(tab.on ? t.foreground : t.muted)
          .when(tab.on, (el) => el.bg(t.selected).map(strong))
          .hover((s) => s.bg(t.hover))
          .on_click(tab.choose)
          .child(tab.label)
          .when(Boolean(tab.count), (el) => el.child(count(tab.count ?? 0))),
      ),
    );
}
