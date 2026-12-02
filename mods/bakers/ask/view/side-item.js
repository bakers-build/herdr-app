// ask/view/side-item: the sidebar's "Asks" row (a side.item), with the badge of what waits for you: blocked agents
// and tickets that wait (not counted twice).
import { div } from "gpui-kit";
import { shared } from "herdr";
import { needing, shownScreen } from "../../shell/state.js";
import { bakery } from "../../ticket/store.js";
import { KEY_DETAIL } from "../../ticket/state.js";
import { tokens } from "../../ui/theme.js";
import { sideRow } from "../../ui/components/side-row.js";
import { asksOn, showAsks } from "../state.js";

export class AsksItem {
  /** @param {import("gpui-kit").Context} _cx */
  render(_cx) {
    if (!asksOn()) return [];
    const t = tokens();
    const screen = shownScreen();
    const waiting =
      needing().length +
      bakery
        .rows({ project: null })
        .filter(
          (r) => (r.attention || r.cli?.status === "blocked") && r.terminal?.status !== "blocked",
        ).length;
    const badge = waiting
      ? div()
          .px(6)
          .h(18)
          .rounded(9)
          .flex()
          .items_center()
          .text_size(11)
          .font_semibold()
          .bg(t.blocked)
          .text_color(String(t.background).length > 7 ? "#0b0f14" : t.background)
          .child(String(waiting))
      : null;
    return sideRow(
      t,
      "side-asks",
      "message",
      "Asks",
      () => showAsks(),
      badge,
      screen === "asks" && !shared(KEY_DETAIL),
    );
  }
}
