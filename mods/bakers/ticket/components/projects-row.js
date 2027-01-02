// ticket/components/projects-row: the row between the tree's head and its rows: what the rows are and how
// many projects, the button of the filters that are on, and the pin that shows only the pinned projects.
import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { count } from "../../ui/components/count.js";
import { icons, radius, row, space, tokens, type } from "../../ui/theme.js";

/** @typedef {import("../../ui/components/entry-row.js").Press} Press */

/** @param {boolean} on @param {Press} press */
function pin(on, press) {
  const t = tokens();
  return h_flex()
    .id("tree-pinned")
    .flex_none()
    .size(row.item)
    .items_center()
    .justify_center()
    .rounded(radius.sm)
    .cursor_pointer()
    .when(on, (el) => el.bg(t.selected))
    .when(!on, (el) => el.hover((s) => s.bg(t.hover)))
    .tooltip(on ? "Show all projects" : "Show only pinned projects")
    .accessibility_label(on ? "Show all projects" : "Show only pinned projects")
    .on_click(press)
    .child(
      svg(on ? icons.pinned : icons.pin)
        .size(15)
        .text_color(on ? t.foreground : t.muted),
    );
}

/** @param {{ title: string, count: number | null, pinned: boolean, onPinned: Press }} o
 *  count: null while it is not known; pinned: whether only the pinned projects show */
export const projectsRow = ({ title, count: n, pinned, onPinned }) =>
  h_flex()
    .id("tree-projects")
    .flex_none()
    .h(row.menu)
    .mt(space.inline_sm)
    .mx(space.inline)
    .px(space.inline)
    .gap(space.inline_xs)
    .items_center()
    .map(type.label_strong)
    .text_color(tokens().muted)
    .child(
      h_flex()
        .flex_1()
        .min_w(0)
        .gap(space.inline_sm)
        .items_center()
        .child(div().min_w(0).truncate().child(title))
        .children(n === null ? [] : [count(n)]),
    )
    .child(pin(pinned, onPinned));
