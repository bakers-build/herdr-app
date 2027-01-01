// shell/view/left: the tabs above an open object's content (blocks project-tabs and ticket-tabs).
import { div } from "gpui-kit";
import { props } from "herdr";
import { tokens } from "../../ui/theme.js";

export default class LeftTabs {
  render() {
    const t = tokens();
    return div()
      .id(`${props()?.kind}-tabs`)
      .size_full()
      .bg(t.surface)
      .border_b(1)
      .border_color(t.border);
  }
}
