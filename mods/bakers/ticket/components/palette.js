// ticket/components/palette: the actions palette: its target, its field, the rows under their titles and the
// notes below them.
import { div } from "gpui-kit";
import { h_flex, Input, v_flex } from "gpui-base";
import { pill } from "../../ui/components/pill.js";
import { mono, note } from "../../ui/components/text.js";
import { radius, row, space, tokens, type } from "../../ui/theme.js";

/** @typedef {(e: any, cx: any) => void} Press */

/** What fills the line between a row's first text and its last. @param {string | null} [text] */
const filling = (text) =>
  div()
    .flex_1()
    .min_w(0)
    .truncate()
    .children(text == null ? [] : [text]);

/** @param {{ id: string, title: string, state: string }} o */
const ticketTexts = ({ id, title, state }) => [mono(id), filling(title), note(state)];

/** @param {{ label: string, reason?: string | null, note?: string, current?: boolean, keys?: string }} o */
const actionTexts = (o) => [
  div().child(o.label),
  filling(o.reason || null).map(type.meta),
  ...(o.note ? [div().map(type.meta).child(o.note)] : []),
  ...(o.current ? [div().child("current")] : []),
  ...(o.keys ? [mono(o.keys)] : []),
];

/**
 * @param {{ key: string, label: string, hot: boolean, usable: boolean,
 *   ticket?: { id: string, title: string, state: string }, reason?: string | null, note?: string,
 *   current?: boolean, keys?: string, onChoose: (cx: any) => void }} o
 *   hot: whether Enter takes it; ticket: shown in place of the label and all that stands beside it
 */
export function paletteRow(o) {
  const t = tokens();
  return h_flex()
    .id(o.key)
    .gap(space.inline)
    .px(space.inline)
    .py(space.inline_xs)
    .rounded(radius.xs)
    .items_center()
    .when(o.hot, (el) => el.bg(t.selected))
    .when(!o.usable, (el) => el.text_color(t.muted))
    .when(o.usable, (el) =>
      el
        .cursor_pointer()
        .hover((s) => s.bg(t.hover))
        .on_click((_e, cx) => o.onChoose(cx)),
    )
    .children(o.ticket ? ticketTexts(o.ticket) : actionTexts(o));
}

/**
 * What the palette is about: a ticket, or a page, of a ticket or of none.
 * @param {{ back: boolean, id?: string | null, page?: string | null, title?: string | null,
 *   state?: string }} o back: whether there is a page below; title, state: the ticket's
 */
export function paletteTarget({ back, id = null, page = null, title = null, state = "" }) {
  const t = tokens();
  const ticket =
    title === null ? [] : [filling(title).text_color(t.foreground), pill(state, { tone: state })];
  return h_flex()
    .id("actions-target")
    .gap(space.inline)
    .items_center()
    .map(type.meta)
    .text_color(t.muted)
    .children(back ? [div().child("‹")] : [])
    .children(id === null ? [] : [mono(id)])
    .children(
      page === null
        ? []
        : [
            div()
              .text_color(t.foreground)
              .child(id === null ? page : `› ${page}`),
          ],
    )
    .children(ticket)
    .children(id === null && page === null ? [div().child("No ticket in front")] : []);
}

/** @param {{ title: string | null, rows: any[] }} o */
const section = ({ title, rows }) => [
  ...(title
    ? [
        note(title, "muted", { id: `actions-section-${title}` })
          .px(space.inline)
          .pt(space.inline_xs),
      ]
    : []),
  ...rows,
];

/**
 * @param {{ focus: import("gpui-kit").FocusHandle, keys: { context: string, actions: [string, Press][] },
 *   target: any, input: import("gpui-base").InputState, sections: { title: string | null, rows: any[] }[],
 *   notes: string[], onLayout: () => void, onPress: Press, onPressOut: (e: any) => void, onKey: Press }} o
 *   keys: the key context around the field and what its keys do; notes: below the rows
 */
export function palette(o) {
  const t = tokens();
  const el = v_flex()
    .id("actions")
    .w(480)
    .h_full()
    .p(space.inline)
    .gap(space.inline_xs)
    .bg(t.popover)
    .rounded(radius.sm) // as its frame, which a square ground would cover at the corners
    .map(type.body)
    .track_focus(o.focus)
    .key_context(o.keys.context)
    .on_size_change(() => o.onLayout())
    .on_mouse_down("left", o.onPress)
    .on_mouse_down_out((e) => o.onPressOut(e))
    .on_key_down(o.onKey)
    .child(o.target)
    .child(
      h_flex()
        .id("actions-field")
        .h(row.bar_sm)
        .px(space.inline)
        .items_center()
        .rounded(radius.sm)
        .border(2)
        .border_color(t.accent)
        .bg(t.surface)
        .text_color(t.foreground)
        .child(Input.new(o.input).w_full()),
    )
    .child(
      v_flex()
        .id("actions-rows")
        .flex_1()
        .min_h(0)
        .overflow_y_scrollbar()
        .text_color(t.foreground)
        .children(o.sections.flatMap(section)),
    )
    .children(o.notes.map((text) => note(text)));
  for (const [action, act] of o.keys.actions) el.on_action(action, act);
  return el;
}
