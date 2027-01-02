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

/** @typedef {{ text: string, press: Press, at: (bounds: any) => void }} Filters
 *   text: how many are on; at: hears where the button stands, with every move of the mouse */

/** @param {Filters} o */
function filtersButton({ text, press, at }) {
  const t = tokens();
  return h_flex()
    .id("tree-active")
    .flex_none()
    .h(row.control_sm)
    .mr(space.inline_xs)
    .px(space.inline)
    .gap(space.inline_xs)
    .items_center()
    .rounded(radius.sm)
    .bg(t.selected)
    .map(type.label)
    .text_color(t.foreground)
    .cursor_pointer()
    .hover((s) => s.opacity(0.88))
    .tooltip("Active filters")
    .on_click(press)
    .on_window_mouse_move((e) => {
      at(/** @type {any} */ (e).bounds);
    })
    .child(text)
    .child(svg(icons.down).size(12).text_color(t.foreground));
}

/** @param {{ title: string, count: number | null, filters: Filters | null, pinned: boolean,
 *   onPinned: Press }} o
 *  count: null while it is not known; filters: null while none is on; pinned: whether only the pinned
 *  projects show */
export const projectsRow = ({ title, count: n, filters, pinned, onPinned }) =>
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
        .id("tree-projects-title")
        .flex_1()
        .min_w(0)
        .gap(space.inline_sm)
        .items_center()
        // at the number too: a narrow column may leave nothing of the title
        .tooltip(title)
        .child(div().min_w(0).truncate().child(title))
        .children(n === null ? [] : [count(n)]),
    )
    .children(filters ? [filtersButton(filters)] : [])
    .child(pin(pinned, onPinned));
