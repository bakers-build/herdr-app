// ui/components/terminal-bar: the bar above a terminal in the modal (core/router.js openTerminal):
// what it is, what Esc does, Send Esc for the agent, and Close. Esc and Close end only the overlay; what
// runs in the terminal goes on.
import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { closeOverlay, props } from "herdr";
import { escapeCloses, sendEscape } from "../../core/escape.js";
import { row, space, tokens, type } from "../theme.js";
import { button } from "./button.js";

/** @param {{ name: string, title: string, where: string | null, goesOn: string, terminal: string | null }} o
 *  name: the start of its ids; goesOn: "the run goes on"; terminal: the address of the one below it */
export function terminalBar({ name, title, where, goesOn, terminal }) {
  const t = tokens();
  const muted = (/** @type {string} */ text) =>
    div().map(type.meta).text_color(t.muted).child(text);
  return (
    h_flex()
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
      // a press in the bar would take the keyboard from the terminal, and no command gives it back to one
      // that stands only in an overlay: Esc would then do nothing
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .child(div().min_w(0).truncate().map(type.item_title).child(title))
      .when(Boolean(where), (el) =>
        el.child(
          muted(where ?? "")
            .min_w(0)
            .truncate(),
        ),
      )
      .child(div().flex_1())
      .child(muted(escapeCloses() ? `Esc closes, ${goesOn}` : "Esc goes to the agent").flex_none())
      .when(terminal !== null, (el) =>
        el.child(
          button(`${name}-escape`, "Send Esc", () => sendEscape(terminal ?? ""), {
            h: row.control_sm,
          }),
        ),
      )
      .child(
        button(`${name}-close`, "Close", () => closeOverlay(props().overlay), {
          h: row.control_sm,
        }),
      )
  );
}
