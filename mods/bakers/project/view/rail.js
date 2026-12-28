// project/view/rail (route project.rail): the rail's button for the Projects tab. The shell's
// rail draws it (rail.item "project").
import { svg } from "gpui-kit";
import { openHome } from "../../core/tabs.js";
import { square } from "../../ui/components/square.js";
import { icons, tokens } from "../../ui/theme.js";

export default class ProjectRail {
  render() {
    const t = tokens();
    return square()
      .id("rail-projects")
      .border_color(t.border)
      .tooltip("Projects")
      .accessibility_label("Projects")
      .on_click(() => openHome("project"))
      .child(svg(icons.folders).size(18).text_color(t.muted));
  }
}
