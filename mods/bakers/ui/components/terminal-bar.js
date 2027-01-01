// ui/components/terminal-bar: the bar above a terminal in the modal (core/router.js openTerminal):
// what it is, that Esc goes to the agent, and Close, the way out. Close ends only the overlay; what
// runs in the terminal goes on.
import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { closeOverlay, props } from "herdr";
import { row, space, tokens, type } from "../theme.js";
import { button } from "./button.js";

/** @param {{ name: string, title: string, where: string | null }} o name: the start of its ids */
export function terminalBar({ name, title, where }) {
  const t = tokens();
  const muted = (/** @type {string} */ text) =>
    div().map(type.meta).text_color(t.muted).child(text);
  return h_flex()
    .id(`${name}-bar`)
    .size_full()
    .min_w(0)
    .px(space.stack)
    .gap(space.inline)
    .items_center()
    .map(type.body)
    .text_color(t.foreground)
    .bg(t.chrome)
    .border_b(1)
    .border_color(t.border)
    .child(div().min_w(0).truncate().map(type.item_title).child(title))
    .when(Boolean(where), (el) =>
      el.child(
        muted(where ?? "")
          .min_w(0)
          .truncate(),
      ),
    )
    .child(div().flex_1())
    .child(muted("Esc goes to the agent").flex_none())
    .child(
      button(`${name}-close`, "Close", () => closeOverlay(props().overlay), { h: row.control_sm }),
    );
}
