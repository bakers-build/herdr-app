// ui/components/related: a list beside an open object: { rows(id),
// state?(id), retry?, add?(id) }. `state` is { loaded, error }: with it a list still loading or failed
// says so, never "None"; Retry performs `retry`, and rows read before stay below the error. `add` is
// the button below the rows, { label, action, reason }: with a reason it is off and says it. A row is
// { id, meta, title, name?, dot?, reason?, open?, tools? } (list-row.js): a click performs `open`, its
// `tools` are buttons of their own, { id, label, action, hover }, off without an action; one with hover
// shows only in the row under the pointer (ui/hover.js). An action is what perform (core/actions.js) takes. Rows are plain data, so that relatedSeen can compare them.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { perform } from "../../core/actions.js";
import { classify } from "../../core/errors.js";
import { icons, radius, row, space, tokens, type } from "../theme.js";
import { listRow, ruled } from "./list-row.js";
import { failureView } from "./state.js";

/** @typedef {import("../../core/side.js").Row} Row */

/** What performs the action, or nothing. @param {any[] | null | undefined} action */
const doing = (action) => (action ? () => void perform(action) : null);

/** @param {Row} r @param {import("../hover.js").Hover} [hover] */
const line = ({ id, open, tools, ...shown }, hover) =>
  listRow(`related-${id}`, {
    ...shown,
    hover,
    onClick: doing(open),
    tools: tools?.map(({ action, ...tool }) => ({ ...tool, onClick: doing(action) })),
  });

/** @param {{ label: string, action: any[], reason: string | null }} o */
function addRow({ label, action, reason }) {
  const t = tokens();
  const el = h_flex()
    .id("related-add")
    .h(row.bar)
    .px(space.inline)
    .gap(space.inline)
    .items_center()
    .rounded(radius.sm)
    .text_color(t.muted)
    .child(svg(icons.plus).size(14))
    .child(label);
  return reason
    ? el.opacity(0.5).tooltip(reason)
    : el
        .cursor_pointer()
        .hover((s) => s.bg(t.hover))
        .on_click(() => void perform(action));
}

/** What a list shows now, to compare: a view that draws it redraws when this changes.
 *  @param {any} r a list @param {string} id */
export function relatedSeen(r, id) {
  const state = r.state?.(id);
  return [r.rows(id), r.add?.(id), state?.loaded, classify(state?.error)?.message];
}

/** One list of an object. @param {any} r @param {string} id
 *  @param {import("../hover.js").Hover} [hover] the view's, for tools that wait for the pointer */
export function relatedList(r, id, hover) {
  const muted = (/** @type {string} */ text) =>
    div().p(space.inline).text_color(tokens().muted).child(text);
  const { loaded, error } = r.state?.(id) ?? { loaded: true, error: null };
  const failure = classify(error);
  const rows = r.rows(id);
  const add = r.add?.(id);
  const el = v_flex().flex_none().gap(space.inline_xs);
  if (failure) el.child(failureView(failure, doing(r.retry)));
  else if (!loaded) el.child(muted("Loading…"));
  else if (!rows.length) el.child(muted("None"));
  return el
    .children(ruled(rows.map((/** @type {Row} */ row) => line(row, hover))))
    .children(add ? [addRow(add)] : []);
}

/** A list that is a tab of its own. @param {any} list */
export function relatedPage(list) {
  const t = tokens();
  return v_flex()
    .id("related-page")
    .size_full()
    .min_h(0)
    .p(space.inline)
    .overflow_y_scrollbar()
    .map(type.body)
    .text_color(t.foreground)
    .bg(t.surface)
    .when(Boolean(list), (el) => el.child(list));
}
