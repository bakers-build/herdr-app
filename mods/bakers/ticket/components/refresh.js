// ticket/components/refresh: the button at the foot of the left column, beside Herdr's own footer.
import { svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { oneLine } from "../../ui/components/text.js";
import { icons, space, tokens, type } from "../../ui/theme.js";

/** @param {import("../presenter/refresh.js").Line & { onClick: () => void }} o */
export function refreshButton({ text, tooltip, reading, onClick }) {
  const t = tokens();
  return h_flex()
    .id("bakers-refresh")
    .size_full()
    .px(space.inline)
    .gap(space.inline_xs)
    .items_center()
    .justify_end()
    .map(type.meta)
    .text_color(t.muted)
    .bg(t.chrome)
    .border_t(1)
    .border_color(t.border)
    .cursor_pointer()
    .hover((s) => s.bg(t.hover))
    .tooltip(tooltip)
    .accessibility_label(tooltip)
    .on_click(() => onClick())
    .child(
      svg(icons.refresh)
        .size(13)
        .flex_none()
        .text_color(t.muted)
        .when(reading, (el) => el.spin(900)),
    )
    .children(text ? [oneLine(text)] : []);
}
