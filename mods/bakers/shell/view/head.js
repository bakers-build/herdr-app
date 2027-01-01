// shell/view/head: the header over the middle and the panel (block detail-head).
import { div } from "gpui-kit";
import { tokens } from "../../ui/theme.js";

export default class Head {
  render() {
    const t = tokens();
    return div().id("head").size_full().bg(t.surface).border_b(1).border_color(t.border);
  }
}
