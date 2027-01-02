// ticket/components/comment: the dialog of one comment: what it is and Close above its text.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { button } from "../../ui/components/button.js";
import { facts } from "../../ui/components/list-row.js";
import { radius, row, space, tokens, type } from "../../ui/theme.js";

/** @param {{ meta: (string | null)[], onClose: () => void, body: any }} o */
export function commentDialog({ meta, onClose, body }) {
  const t = tokens();
  return v_flex()
    .id("comment")
    .size_full()
    .min_h(0)
    .bg(t.surface)
    .rounded(radius.sm) // as its frame
    .map(type.body)
    .text_color(t.foreground)
    .child(
      h_flex()
        .id("comment-head")
        .flex_none()
        .h(row.bar)
        .px(space.stack)
        .gap(space.inline)
        .items_center()
        .border_b(1)
        .border_color(t.border)
        .child(facts(meta))
        .child(div().flex_1())
        .child(button("comment-close", "Close", () => onClose(), { h: row.control_sm })),
    )
    .child(body);
}
