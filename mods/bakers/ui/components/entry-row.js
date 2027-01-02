// ui/components/entry-row: the row of an entry with an identifier, a title and mostly a dot.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { radius, space, tokens } from "../theme.js";
import { runDot } from "./dot.js";
import { mono } from "./text.js";

/** @typedef {(e: any, cx: import("gpui-kit").Context) => void} Press */
/**
 * @typedef {{ form: "wide", name: string, title: string, dot?: import("../../core/side.js").RowDot | null,
 *   press: Press, after?: any[] }} Entry
 *   wide: the dot beside the identifier, the title below, and `after` at the right end
 */

/** @param {string} id @param {Entry} o */
export function entryRow(id, { name, title, dot, press, after = [] }) {
  const t = tokens();
  return h_flex()
    .id(id)
    .p(space.inline)
    .gap(space.group)
    .items_center()
    .rounded(radius.sm)
    .cursor_pointer()
    .hover((s) => s.bg(t.hover))
    .on_click(press)
    .child(
      v_flex()
        .flex_1()
        .min_w(0)
        .gap(space.inline_xs)
        .child(
          h_flex()
            .h(16)
            .gap(space.inline)
            .items_center()
            .child(mono(name).flex_none().text_color(t.muted))
            .children(dot ? [runDot(dot.state, { title: dot.title })] : []),
        )
        .child(div().min_w(0).truncate().child(title)),
    )
    .children(after);
}
