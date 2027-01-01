// ui/components/list-row: a row of a list beside the open object: its facts in one muted line, with a
// dot at the end, and its title below. Between two rows stands a rule.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { radius, row, space, tokens, type } from "../theme.js";
import { button } from "./button.js";
import { runDot } from "./dot.js";
import { mono } from "./text.js";

/**
 * @typedef {{ meta: (string | null | undefined)[], title: string, name?: string | null,
 *   dot?: import("../../core/side.js").RowDot | null, reason?: string | null, onClick?: ((e: any, cx: any) => void) | null,
 *   tools?: { id: string, label: string, hover?: boolean, onClick: (() => void) | null }[],
 *   hover?: import("../hover.js").Hover, on?: boolean }} ListRow
 *   name: an identifier before the facts; reason: a line below the title; on: the keyboard is on the row; a
 *   tool without onClick is off, one with hover stands there only while the pointer, which the view's
 *   hover tells, or the keyboard is on the row
 */

/** A muted text in the size of a row's facts. @param {string} text */
const fact = (text) => div().map(type.label).text_color(tokens().muted).child(text);

/** Facts as one line. @param {(string | null | undefined)[]} parts */
export const facts = (parts) => fact(parts.filter(Boolean).join(" · "));

/** @param {string} id @param {ListRow} o */
export function listRow(id, o) {
  const { meta, title, name, dot, reason, onClick, tools = [], hover, on = false } = o;
  const t = tokens();
  const waits = hover && tools.some((tool) => tool.hover);
  return h_flex()
    .id(id)
    .min_w(0)
    .px(space.inline)
    .py(space.stack)
    .gap(space.stack)
    .items_center()
    .rounded(radius.sm)
    .when(on, (el) => el.bg(t.selected))
    .when(Boolean(onClick), (el) =>
      el
        .cursor_pointer()
        .hover((s) => s.bg(t.hover))
        .on_click(onClick ?? (() => {})),
    )
    .when(Boolean(waits), (el) => el.on_hover((over, cx) => hover?.set(id, over, cx)))
    .child(
      v_flex()
        .flex_1()
        .min_w(0)
        .gap(space.inline_sm)
        .child(
          h_flex()
            .h(16)
            .gap(space.inline)
            .items_center()
            .children(name ? [mono(name).flex_none().text_color(t.muted)] : [])
            .child(facts(meta).flex_1().min_w(0).truncate())
            .children(dot ? [runDot(dot.state, { title: dot.title })] : []),
        )
        .child(div().min_w(0).truncate().child(title))
        .children(reason ? [fact(reason)] : []),
    )
    .children(
      tools
        .filter((tool) => !tool.hover || !hover || on || hover.at === id)
        .map((tool) =>
          button(
            `${id}-${tool.id}`,
            tool.label,
            (_e, cx) => {
              cx.stop_propagation(); // the row's own click stays out
              tool.onClick?.();
            },
            { h: row.control_sm, disabled: !tool.onClick },
          ),
        ),
    );
}

/** The line between two rows. */
const rule = () => div().h(1).flex_none().mx(space.inline).bg(tokens().border);

/** Rows with a rule between them. @param {any[]} rows */
export const ruled = (rows) => rows.flatMap((el, i) => (i ? [rule(), el] : [el]));
