// ui/components/related: the lists other modules add to an object's detail, in their order
// (registry type manage.related: { of, label, order?, rows(id), open?(id), state?(id), retry?,
// tool?(id), optional?, route? }). A click performs open(row id); without `open` a row is no link.
// An `optional` list without rows is not drawn. `state` is { loaded, error }: with it a list still loading or failed says so, never "None"; Retry
// performs `retry`, and rows read before stay below the error. `tool` is a button beside the label,
// { label, action, reason }: with a reason it is disabled and says it. A row is { id, label, note,
// reason?, tools? }: with a reason it is no link and shows it; its `tools` are buttons of its own,
// { id, label, action }. An `action` is what perform (core/actions.js) takes. A list with a `route`
// has a view of its own, which whoever draws the object makes once and passes in `views`: it is told
// the object before every drawing, also while there are no rows, and draws in place of the rows.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { perform } from "../../core/actions.js";
import { classify } from "../../core/errors.js";
import { all } from "../../core/registry.js";
import { row, space, tokens, type } from "../theme.js";
import { button } from "./button.js";
import { failureView } from "./state.js";

const SMALL = { h: row.tag };

/**
 * @typedef {{ id: string, label: string, note: string, reason?: string | null,
 *   tools?: { id: string, label: string, action: any[] }[] }} Row
 */

/** The label, with the list's button beside it. @param {any} r @param {string} id */
function head(r, id) {
  const t = tokens();
  const label = div().map(type.label).text_color(t.muted).child(r.label);
  const tool = r.tool?.(id);
  if (!tool) return label;
  return h_flex()
    .items_center()
    .justify_between()
    .gap(space.inline)
    .child(label)
    .child(
      button(`related-tool-${r.id}`, tool.label, () => void perform(tool.action), {
        ...SMALL,
        disabled: Boolean(tool.reason),
        reason: tool.reason ?? undefined,
      }),
    );
}

/** A row; one with a reason or buttons has its note, and the reason, below its label.
 *  @param {any} r @param {Row} row */
function line(r, row) {
  const t = tokens();
  const link = Boolean(r.open) && !row.reason;
  const label = div()
    .min_w(0)
    .truncate()
    .text_color(link ? t.accent : t.foreground)
    .child(row.label);
  const note = div().map(type.meta).text_color(t.muted).child(row.note);
  const el = h_flex().id(`related-${row.id}`).min_w(0).gap(space.inline);
  if (link)
    el.cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .on_click(() => void perform(r.open(row.id)));
  if (link && !row.tools) return el.child(label).child(note.flex_none());
  return el
    .child(
      v_flex()
        .flex_1()
        .min_w(0)
        .child(label)
        .child(note.min_w(0).truncate())
        .when(Boolean(row.reason), (e) =>
          e.child(
            div()
              .map(type.meta)
              .text_color(t.muted)
              .child(row.reason ?? ""),
          ),
        ),
    )
    .children(
      (row.tools ?? []).map((tool) =>
        button(
          `related-${row.id}-${tool.id}`,
          tool.label,
          (_e, cx) => {
            cx.stop_propagation(); // the row's own click stays out
            void perform(tool.action);
          },
          SMALL,
        ),
      ),
    );
}

/** What a list shows now, to compare: a view that draws it redraws when this changes.
 *  @param {any} r a list @param {string} id */
export function relatedSeen(r, id) {
  const state = r.state?.(id);
  return [r.rows(id), r.tool?.(id), state?.loaded, classify(state?.error)?.message];
}

/** One list of an object. @param {any} r @param {string} id
 *  @param {{ render(cx?: any): any }} [view] draws the rows in their place */
export function relatedList(r, id, view) {
  const muted = (/** @type {string} */ text) => div().text_color(tokens().muted).child(text);
  const { loaded, error } = r.state?.(id) ?? { loaded: true, error: null };
  const failure = classify(error);
  const rows = r.rows(id);
  const el = v_flex().id(`related-${r.id}`).gap(space.hair).child(head(r, id));
  if (failure) el.child(failureView(failure, r.retry ? () => void perform(r.retry) : null));
  else if (!loaded) el.child(muted("Loading…"));
  else if (!rows.length) el.child(muted("None"));
  if (view && rows.length) return el.child(view.render());
  return el.children(rows.map((/** @type {Row} */ row) => line(r, row)));
}

/** A list that is a tab of its own. @param {any} list */
export function relatedPage(list) {
  const t = tokens();
  return v_flex()
    .id("related-page")
    .size_full()
    .min_h(0)
    .p(space.stack)
    .overflow_y_scrollbar()
    .map(type.body)
    .text_color(t.foreground)
    .bg(t.surface)
    .when(Boolean(list), (el) => el.child(list.flex_none()));
}

/** The related lists of an object. @param {string} of the object's list @param {string} id
 *  @param {Record<string, { show(id: string): void, render(cx?: any): any }>} [views] by list
 *  @returns {any[]} */
export function related(of, id, views = {}) {
  const its = all("manage.related").filter((r) => r.of === of);
  for (const r of its) views[r.id]?.show(id);
  return its
    .filter((r) => !(r.optional && !r.rows(id).length))
    .map((r) => relatedList(r, id, views[r.id]));
}
