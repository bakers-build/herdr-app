// ticket/view/switcher-button: the top bar's Tickets button (a top.tool): the ticket switcher.
import { div, svg } from "gpui-kit";
import { flockIcon, tokens } from "../../ui/theme.js";
import { openSwitcher } from "../state.js";

export class SwitcherButton {
  /** @param {import("gpui-kit").Context} _cx */
  render(_cx) {
    const t = tokens();
    /** @param {unknown} _e @param {import("gpui-kit").Context} cx */
    const stop = (_e, cx) => cx.stop_propagation();
    // bakers: the ticket switcher (Ctrl+Tab). The Asks are in the sidebar. top.js's 30 px tool button.
    return div()
      .id("bk-tickets")
      .tooltip("Tickets (⌃Tab, ⌘⇧K)")
      .size(30)
      .flex_none()
      .flex()
      .items_center()
      .justify_center()
      .rounded(15)
      .text_color(t.muted)
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_mouse_down("left", stop)
      .on_click(() => openSwitcher())
      .child(svg(flockIcon("grid")).size(15));
  }
}
