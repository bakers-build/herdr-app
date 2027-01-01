// ui/components/button: a button as drawn: a 1 px border; primary is solid and
// semibold; disabled shows half as strong and says why.
import { h_flex } from "gpui-base";
import { half, radius, row, space, strong, tokens, type } from "../theme.js";

/**
 * @param {string} id
 * @param {string} label
 * @param {((e: any, cx: any) => void) | null} onClick
 * @param {{ primary?: boolean, h?: number, px?: number, disabled?: boolean, reason?: string }} [o]
 */
export function button(id, label, onClick, o = {}) {
  const t = tokens();
  const shown = (/** @type {import("../theme.js").Color} */ color) =>
    o.disabled ? half(color, t.surface) : color;
  const el = h_flex()
    .id(id)
    .flex_none()
    .h(o.h ?? row.control)
    .px(o.px ?? (o.primary ? space.stack : space.inline))
    .items_center()
    .rounded(radius.sm)
    .map(type.label)
    .when(Boolean(o.primary), (e) =>
      e.bg(shown(t.solid)).text_color(shown(t.solid_foreground)).map(strong),
    )
    .when(!o.primary, (e) =>
      e.border(1).border_color(shown(t.border)).bg(t.surface).text_color(shown(t.foreground)),
    )
    .child(label);
  if (o.disabled)
    return el.disabled(true).when(Boolean(o.reason), (e) => e.tooltip(o.reason ?? ""));
  return onClick
    ? el
        .cursor_pointer()
        .hover((s) => s.opacity(0.88))
        .on_click(onClick)
    : el;
}
