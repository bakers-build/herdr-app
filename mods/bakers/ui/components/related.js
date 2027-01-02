// ui/components/related: a list beside an open object: { rows(id) or groups(id),
// state?(id), retry?, add?(id) }. A group (core/side.js) is a heading with its rows below. `state` is { loaded, error }: with it a list still loading or failed
// says so, never "None"; Retry performs `retry`, and rows read before stay below the error. `add` is
// the button below the rows, { label, action, reason }: with a reason it is off and says it. A row is
// { id, meta, title, name?, dot?, reason?, open?, tools? } (list-row.js): a click performs `open`, its
// `tools` are buttons of their own, { id, label, action, hover }, off without an action; one with hover
// shows only in the row under the pointer (ui/hover.js) or the keyboard (ui/cursor.js). An action is what perform (core/actions.js) takes. Rows are plain data, so that relatedSeen can compare them.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { perform } from "../../core/actions.js";
import { classify } from "../../core/errors.js";
import { icons, radius, row, space, tokens, type } from "../theme.js";
import { count } from "./count.js";
import { listRow, ruled } from "./list-row.js";
import { hears } from "./panel.js";
import { failureView } from "./state.js";

/** @typedef {import("../../core/side.js").Row} Row */
/** @typedef {import("../../core/side.js").Group} Group */
/** @typedef {{ key: string, kind: "group", group: Group } | { key: string, kind: "row", row: Row }} Line
 *   what the keyboard can be on; key: its element's id */
/** @typedef {{ hover?: import("../hover.js").Hover, cursor?: import("../cursor.js").Cursor<Line>,
 *   scroll?: import("gpui-base").ScrollHandle, places?: import("../places.js").Places }} Kept what the view
 *   keeps for its list: hover for tools that wait for the pointer, cursor for the keyboard, scroll to bring
 *   the cursor into view: the list then scrolls itself; places, with scroll, for a menu opened by a key */

/** What performs the action, or nothing. @param {any[] | null | undefined} action */
const doing = (action) => (action ? () => void perform(action) : null);

/** What stands above the lines: a failure, or that there are none. */
const ABOVE = "related-above";
const rowKey = (/** @type {Row} */ r) => `related-${r.id}`;
const groupKey = (/** @type {Group} */ g) => `group-${g.id}`;

/** @param {Row} r @param {Kept} kept */
function line(r, { hover, cursor }) {
  const { id, open, tools, ...shown } = r;
  return listRow(rowKey(r), {
    ...shown,
    hover,
    on: cursor?.at === rowKey(r),
    onClick: doing(open),
    tools: tools?.map(({ action, ...tool }) => ({ ...tool, onClick: doing(action) })),
  });
}

/** A group's heading: whether it is open, its name and how many it has. @param {Group} g @param {Kept} kept */
function heading(g, { cursor }) {
  const t = tokens();
  return h_flex()
    .id(groupKey(g))
    .flex_none()
    .h(row.bar_sm)
    .px(space.inline)
    .gap(space.inline)
    .items_center()
    .rounded(radius.sm)
    .map(type.label)
    .text_color(t.muted)
    .when(cursor?.at === groupKey(g), (el) => el.bg(t.selected))
    .cursor_pointer()
    .hover((s) => s.bg(t.hover))
    .on_click(() => void perform(g.toggle))
    .child(
      svg(g.open ? icons.down : icons.right)
        .size(12)
        .flex_none(),
    )
    .child(g.label)
    .child(count(g.count));
}

/** What the keyboard moves through: the headings and rows as they are drawn. @param {any} r a list
 *  @param {string} id @returns {Line[]} */
export function relatedLines(r, id) {
  const rows = (/** @type {Row[]} */ list) =>
    list.map((row) => /** @type {Line} */ ({ key: rowKey(row), kind: "row", row }));
  if (!r.groups) return rows(r.rows(id));
  return r
    .groups(id)
    .flatMap((/** @type {Group} */ group) => [
      { key: groupKey(group), kind: "group", group },
      ...rows(group.rows),
    ]);
}

/** Tells the list's places how high a child is. @param {any} el @param {string} key @param {Kept} kept */
const measured = (el, key, { places }) =>
  places
    ? el.on_size_change((/** @type {{ height: number }} */ size) =>
        places.measured(key, size.height),
      )
    : el;

/** Where the menu of the line the keyboard is on opens: below it, their right edges in line. Null while that
 *  is not known: Herdr chooses. @param {Kept} kept @param {number} width the menu's */
export function belowCursor({ cursor, scroll, places }, width) {
  const line = scroll && places?.below(cursor?.at ?? null, space.inline_xs, scroll);
  return line ? { x: line.right - width, y: line.bottom } : null;
}

/** A press puts the keyboard on the line; the page below it takes the keyboard. @param {any} el
 *  @param {string} key @param {Kept} kept */
const pressable = (el, key, { cursor }) =>
  cursor
    ? el.on_mouse_down(
        "left",
        (/** @type {unknown} */ _e, /** @type {import("gpui-kit").Context} */ cx) => {
          cursor.at = key;
          cx.notify();
        },
      )
    : el;

/** The headings and rows with the rules between rows, each with its key. @param {any} r @param {string} id
 *  @param {Kept} kept @returns {{ key: string | null, el: any }[]} */
function drawn(r, id, kept) {
  const rows = (/** @type {Row[]} */ list) => {
    const keys = list.flatMap((row, i) => (i ? [null, rowKey(row)] : [rowKey(row)]));
    const els = ruled(list.map((row) => pressable(line(row, kept), rowKey(row), kept)));
    return els.map((el, i) => {
      const key = keys[i];
      return { key, el: key === null ? el : measured(el, key, kept) };
    });
  };
  if (!r.groups) return rows(r.rows(id));
  return r.groups(id).flatMap((/** @type {Group} */ g) => [
    {
      key: groupKey(g),
      el: measured(pressable(heading(g, kept), groupKey(g), kept), groupKey(g), kept),
    },
    ...rows(g.rows),
  ]);
}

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
  const lines = r.groups ? r.groups(id) : r.rows(id);
  return [lines, r.add?.(id), state?.loaded, classify(state?.error)?.message];
}

/** Brings the line the keyboard went to into view, once. @param {(string | null)[]} keys the children's
 *  @param {Kept} kept */
function reveal(keys, { cursor, scroll }) {
  if (!cursor || !scroll || cursor.at === cursor.shown) return;
  const at = cursor.at === null ? -1 : keys.indexOf(cursor.at);
  if (at < 0) return;
  cursor.shown = cursor.at;
  scroll.scroll_to_item(at);
}

/** One list of an object. @param {any} r @param {string} id @param {Kept} [kept] */
export function relatedList(r, id, kept = {}) {
  const muted = (/** @type {string} */ text) =>
    div().p(space.inline).text_color(tokens().muted).child(text);
  const { loaded, error } = r.state?.(id) ?? { loaded: true, error: null };
  const failure = classify(error);
  const lines = drawn(r, id, kept);
  const add = r.add?.(id);
  const above = failure
    ? [failureView(failure, doing(r.retry))]
    : !loaded
      ? [muted("Loading…")]
      : lines.length
        ? []
        : [muted("None")];
  const keys = [...above.map(() => ABOVE), ...lines.map((l) => l.key)];
  reveal(keys, kept);
  const { scroll, places } = kept;
  if (places) places.keys = keys;
  return v_flex()
    .gap(space.inline_xs)
    .when(!scroll, (el) => el.flex_none())
    .when(Boolean(scroll), (el) =>
      el
        .id("related-rows")
        .size_full()
        .min_h(0)
        .overflow_y_scrollbar()
        .track_scroll(/** @type {import("gpui-base").ScrollHandle} */ (scroll)),
    )
    .when(Boolean(places), (el) =>
      el.on_window_mouse_move((/** @type {any} */ e) => places?.stands(e.bounds)),
    )
    .children(above.map((el) => measured(div().id(ABOVE).flex_none().child(el), ABOVE, kept)))
    .children(lines.map(({ el }) => el.flex_none()))
    .children(add ? [addRow(add).flex_none()] : []);
}

/** A list that is a tab of its own. @param {any} list
 *  @param {{ scrolls?: boolean } & import("./panel.js").Keyboard} [o] scrolls: false for a list that
 *  scrolls itself */
export function relatedPage(list, { scrolls = true, focus, onKey } = {}) {
  const t = tokens();
  return v_flex()
    .id("related-page")
    .size_full()
    .min_h(0)
    .p(space.inline)
    .when(scrolls, (el) => el.overflow_y_scrollbar())
    .map(type.body)
    .text_color(t.foreground)
    .bg(t.surface)
    .map((el) => hears(el, { focus, onKey }))
    .when(Boolean(list), (el) => el.child(list));
}
