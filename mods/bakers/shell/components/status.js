// shell/components/status: the status bar, its items at the right end.
import { h_flex } from "gpui-base";
import { space, tokens, type } from "../../ui/theme.js";

/** @param {{ items: any[], onResize: (size: { width: number }, cx: any) => void }} o */
export function statusBar({ items, onResize }) {
  const t = tokens();
  return h_flex()
    .id("bakers-status")
    .size_full()
    .px(space.stack)
    .gap(space.inline)
    .items_center()
    .justify_end()
    .map(type.meta)
    .text_color(t.muted)
    .bg(t.chrome)
    .border_t(1)
    .border_color(t.border)
    .on_size_change(onResize)
    .children(items);
}
