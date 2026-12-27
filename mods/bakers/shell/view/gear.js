// shell/view/gear (route shell.gear): the button at the rail's foot that opens Manage bakers. Its
// dot shows while tickets wait for an offline runner of yours (shared bakers.waitingOffline).
import { div, svg } from "gpui-kit";
import { shared } from "herdr";
import { perform } from "../../core/actions.js";
import { dot } from "../../ui/components/dot.js";
import { square } from "../../ui/components/square.js";
import { icons, tokens } from "../../ui/theme.js";

export default class Gear {
  render() {
    const t = tokens();
    const waiting = /** @type {{ label: string }[]} */ (shared("bakers.waitingOffline") ?? []);
    const text = waiting.length
      ? `Manage bakers. Tickets wait for an offline runner: ${waiting.map((r) => r.label).join(", ")}`
      : "Manage bakers";
    return square()
      .id("rail-manage")
      .relative()
      .border_color(t.border)
      .tooltip(text)
      .accessibility_label(text)
      .on_click(() => void perform(["manage.open"]))
      .child(svg(icons.gear).size(18).text_color(t.muted))
      .when(waiting.length > 0, (/** @type {any} */ el) =>
        el.child(div().id("rail-manage-dot").absolute().top(2).right(2).child(dot("blocked"))),
      );
  }
}
