// ticket/view/side-item: the sidebar's "Tickets" row (a side.item): the Tickets screen.
import { showOverview, shownScreen } from "../../shell/state.js";
import { tokens } from "../../ui/theme.js";
import { sideRow } from "../../ui/components/side-row.js";

export class TicketsItem {
  /** @param {import("gpui-kit").Context} _cx */
  render(_cx) {
    return sideRow(
      tokens(),
      "side-overview",
      "grid",
      "Tickets",
      () => showOverview(),
      null,
      shownScreen() === "overview",
    );
  }
}
