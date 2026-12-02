// chat/view/terminal-button: the top bar's terminal button (a top.tool): the shown agent's terminal in a
// window. Nothing without a current terminal.
import { div, svg } from "gpui-kit";
import { currentTerminal } from "../../shell/state.js";
import { flockIcon, tokens } from "../../ui/theme.js";
import { openTerminal } from "../state.js";

export class TerminalButton {
  /** @param {import("gpui-kit").Context} _cx */
  render(_cx) {
    const t = tokens();
    const cur = currentTerminal();
    if (!cur) return [];
    /** @param {unknown} _e @param {import("gpui-kit").Context} cx */
    const stop = (_e, cx) => cx.stop_propagation();
    // top.js's 30 px tool button, as legacy drew it.
    return div()
      .id("terminal")
      .tooltip("Agent's terminal in a window")
      .size(30)
      .flex_none()
      .flex()
      .items_center()
      .justify_center()
      .rounded(15)
      .text_color(t.muted)
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_mouse_down("left", stop)
      .on_click(() => openTerminal(cur))
      .child(svg(flockIcon("terminal")).size(16));
  }
}
