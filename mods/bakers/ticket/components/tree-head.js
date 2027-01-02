// ticket/components/tree-head: what stands above the tree: the logo, the search and the filter's button; and
// the one button of a sidebar too narrow for the tree.
import { image, svg } from "gpui-kit";
import { h_flex, Input } from "gpui-base";
import { button } from "../../ui/components/button.js";
import { count } from "../../ui/components/count.js";
import { icons, radius, row, space, tokens } from "../../ui/theme.js";

/** @typedef {(e: any, cx: import("gpui-kit").Context) => void} Press */
/** @typedef {{ context: string | null, actions: [string, Press][] }} Keys
 *   context: the key context around the field while its keys do something else; actions: what these do */

/** @param {{ input: import("gpui-base").InputState, searching: boolean, keys: Keys, onPress: Press }} o */
function search({ input, searching, keys, onPress }) {
  const t = tokens();
  const el = h_flex()
    .id("tree-search")
    .flex_1()
    .min_w(0)
    .h(row.control)
    .px(space.inline_lg)
    .items_center()
    .rounded(radius.sm)
    .border(1)
    .border_color(searching ? t.accent : t.border)
    .bg(t.surface)
    .when(keys.context !== null, (el) => el.key_context(keys.context ?? ""))
    .on_mouse_down("left", onPress)
    .child(Input.new(input).w_full());
  for (const [action, act] of keys.actions) el.on_action(action, act);
  return el;
}

/** @param {{ filters: number, onFilter: Press, onFilterAt: (bounds: any) => void }} o */
function filterButton({ filters, onFilter, onFilterAt }) {
  const t = tokens();
  return button("tree-filter", "Filter", onFilter, { px: space.inline_lg })
    .gap(space.inline)
    .on_window_mouse_move((e) => {
      onFilterAt(/** @type {any} */ (e).bounds);
    })
    .when(filters > 0, (el) => el.border_color(t.accent).bg(t.selected).child(count(filters)))
    .child(svg(icons.down).size(12).text_color(t.foreground));
}

/**
 * @param {{ input: import("gpui-base").InputState, searching: boolean, keys: Keys, onPress: Press,
 *   filters: number, onFilter: Press, onFilterAt: (bounds: any) => void }} o
 *   searching: whether the field has the keyboard; filters: how many kinds are on; onFilterAt: hears where
 *   the button stands, with every move of the mouse
 */
export const treeHead = (o) =>
  h_flex()
    .id("tree-head")
    .flex_none()
    .gap(space.inline)
    .p(space.stack)
    .items_center()
    .border_b(1)
    .border_color(tokens().border)
    .child(image(icons.bakers).size(28).flex_none())
    .child(search(o))
    .child(filterButton(o));

/** @param {() => void} onClick */
export const widenButton = (onClick) =>
  button("tree-widen", "", () => onClick(), { h: row.bar_sm })
    .tooltip("Show projects and tickets")
    .child(svg(icons.folders).size(16));
