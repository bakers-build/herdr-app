// project/components/figures: a project's figures in a period, as tiles.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { fact, title } from "../../ui/components/text.js";
import { icons, radius, row, space, tokens, type } from "../../ui/theme.js";

/** @typedef {{ label: string, value: string, unit?: string }} Tile */

/** @param {string} period @param {() => void} onPeriod */
function periodButton(period, onPeriod) {
  const t = tokens();
  return h_flex()
    .id("project-period")
    .h(row.item)
    .px(space.inline)
    .gap(space.inline_sm)
    .items_center()
    .rounded(radius.sm)
    .map(type.label)
    .text_color(t.muted)
    .cursor_pointer()
    .hover((s) => s.bg(t.hover))
    .on_click(() => onPeriod())
    .child(period)
    .child(svg(icons.down).size(12));
}

/** @param {Tile} o */
const tile = ({ label, value, unit }) =>
  v_flex()
    .gap(space.inline_xs)
    .child(fact(label))
    .child(
      h_flex()
        .items_end()
        .gap(space.inline_xs)
        .child(div().map(type.figure).child(value))
        .children(unit ? [fact(unit).pb(space.hair)] : []), // brings both lines of letters level
    );

/** @param {{ period: string, onPeriod: () => void, tiles: Tile[] | null, failure: any }} o
 *  tiles: null while there is nothing to show but the failure */
export const figures = ({ period, onPeriod, tiles, failure }) =>
  v_flex()
    .id("project-statistics")
    .px(space.group)
    .gap(space.stack)
    .child(
      h_flex()
        .items_center()
        .justify_between()
        .child(title("Statistics"))
        .child(periodButton(period, onPeriod)),
    )
    .children(failure ? [failure] : [])
    .children(
      tiles
        ? [
            h_flex()
              .flex_wrap()
              .justify_between()
              .gap(space.gutter)
              .pr(space.inline)
              .children(tiles.map(tile)),
          ]
        : [],
    );
