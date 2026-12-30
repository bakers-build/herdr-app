// ui/components/terminal-bar: the bar above a terminal in the modal (core/router.js openTerminal):
// what it is, that Esc goes to the agent, and Close, the way out. Close ends only the overlay; what
// runs in the terminal goes on.
import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { closeOverlay, props } from "herdr";
import { tokens, UI_FONT } from "../theme.js";
import { button } from "./button.js";

/** @param {{ name: string, title: string, where: string | null }} o name: the start of its ids */
export function terminalBar({ name, title, where }) {
  const t = tokens();
  const muted = (/** @type {string} */ text) => div().text_size(11).text_color(t.muted).child(text);
  return h_flex()
    .id(`${name}-bar`)
    .size_full()
    .min_w(0)
    .px(12)
    .gap(10)
    .items_center()
    .font_family(UI_FONT)
    .text_size(12)
    .text_color(t.foreground)
    .bg(t.chrome)
    .border_b(1)
    .border_color(t.border)
    .child(div().min_w(0).truncate().font_semibold().child(title))
    .when(Boolean(where), (el) =>
      el.child(
        muted(where ?? "")
          .min_w(0)
          .truncate(),
      ),
    )
    .child(div().flex_1())
    .child(muted("Esc goes to the agent").flex_none())
    .child(button(`${name}-close`, "Close", () => closeOverlay(props().overlay), { h: 24 }));
}
