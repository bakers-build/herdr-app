// ui/components/side-row: one row of the Bakery sidebar: 10 px in, a 22 px icon column, then the label, so the
// labels and the right edges (a badge) line up with the rows under them. `on`: the row of the shown screen.
import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { flockIcon } from "../theme.js";

/** @param {import("../theme.js").Theme} t @param {string} id @param {string} icon @param {string} label @param {() => unknown} action @param {import("gpui-kit").Element | null} [badge] @param {boolean} [on] */
export function sideRow(t, id, icon, label, action, badge, on = false) {
  /** @param {unknown} _e @param {import("gpui-kit").Context} cx */
  const stop = (_e, cx) => cx.stop_propagation();
  return h_flex()
    .id(id)
    .h(32)
    .px(10)
    .gap(10)
    .items_center()
    .rounded(8)
    .text_size(13)
    .text_color(t.foreground)
    .when(on, (el) => el.bg(t.selected))
    .hover((s) => s.bg(on ? t.selected : t.hover))
    .on_mouse_down("left", stop)
    .on_click(action)
    .child(
      h_flex()
        .w(22)
        .flex_none()
        .justify_center()
        .child(svg(flockIcon(icon)).size(15).text_color(t.muted)),
    )
    .child(div().flex_1().min_w(0).truncate().child(label))
    .when(Boolean(badge), (el) => el.child(/** @type {import("gpui-kit").Element} */ (badge)));
}
