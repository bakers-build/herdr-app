// ui/components/output: a text a program wrote, such as its errors: a heading with Copy, then the text in the
// mono font with its line breaks, in a limited height that scrolls. Or why there is none to show.
import { div } from "gpui-kit";
import { h_flex, Scrollbar, v_flex } from "gpui-base";
import { radius, row, space, tokens, type } from "../theme.js";
import { button } from "./button.js";
import { failureView } from "./state.js";

/** The text's height at most, in px. */
const MAX_H = 240;

/** @typedef {{ title: string, note?: string | null, lines?: string[] | null,
 *   scroll?: import("gpui-base").ScrollHandle | null,
 *   onCopy?: ((e: any, cx: import("gpui-kit").Context) => void) | null,
 *   failure?: { kind: string, message: string, retry: boolean } | null,
 *   onRetry?: ((e: any, cx: import("gpui-kit").Context) => void) | null }} Output
 *   note: a muted line above the text, or instead of it; scroll: made by the view, which shows the end
 *   with scroll_to_item(lines.length), the empty line below the last one */

/** A line as tall as the others, also an empty one. @param {string} text */
const line = (text) =>
  div()
    .w_full()
    .min_w(0)
    .flex_none()
    .child(text.replaceAll("\t", "    ") || " ");

/** Whether the text has more to show the way the wheel turns.
 *  @param {import("gpui-base").ScrollHandle} scroll @param {number} delta above 0 towards the start */
function more(scroll, delta) {
  const { y } = scroll.offset();
  if (delta > 0) return y > 0;
  return y + scroll.viewport_size().height < scroll.content_size().height - 1;
}

/** @param {string} name @param {string[]} lines @param {Output["scroll"]} scroll */
function box(name, lines, scroll) {
  const t = tokens();
  return (
    div()
      .id(`${name}-box`)
      .relative()
      .w_full()
      .min_w(0)
      .rounded(radius.sm)
      .border(1)
      .border_color(t.border)
      .bg(t.raised)
      // Herdr scrolls every area below the pointer: the tab would take the text away from under it
      .on_scroll_wheel((e, cx) => {
        if (scroll && more(scroll, e.delta.y)) cx.stop_propagation();
      })
      // not overflow_y_scrollbar: its wrapper gives max_h's area nothing to scroll (Herdr 0.1.21)
      .child(
        v_flex()
          .id(name)
          .w_full()
          .min_w(0)
          .max_h(MAX_H)
          .overflow_y_scroll()
          .when(Boolean(scroll), (el) =>
            el.track_scroll(/** @type {import("gpui-base").ScrollHandle} */ (scroll)),
          )
          .pl(space.inline)
          .pr(space.stack) // room for the scrollbar
          .py(space.inline)
          .map(type.data_plain)
          .children([...lines.map(line), div().h(1).flex_none()]),
      )
      .child(Scrollbar.vertical(name).absolute().inset_0())
  );
}

/** @param {string} id @param {Output} o */
export function output(id, o) {
  const muted = tokens().muted;
  return v_flex()
    .id(id)
    .w_full()
    .min_w(0)
    .px(space.inline)
    .pb(space.stack)
    .gap(space.inline_sm)
    .child(
      h_flex()
        .min_h(row.control_sm)
        .items_center()
        .child(div().flex_1().min_w(0).map(type.label).text_color(muted).child(o.title))
        .children(o.onCopy ? [button(`${id}-copy`, "Copy", o.onCopy, { h: row.control_sm })] : []),
    )
    .children(o.note ? [div().map(type.label).text_color(muted).child(o.note)] : [])
    .children(o.failure ? [failureView(o.failure, o.onRetry)] : [])
    .children(o.lines ? [box(`${id}-text`, o.lines, o.scroll)] : []);
}
