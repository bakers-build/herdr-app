// shell/components/head: the header's two rows: where the open object belongs, its name, dot, title and
// Actions; then its state, facts and links.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { runDot } from "../../ui/components/dot.js";
import { pill } from "../../ui/components/pill.js";
import { icons, row, space, tokens, type } from "../../ui/theme.js";

/** @typedef {import("../../core/side.js").Head} HeadData */
/** @typedef {(e: unknown, cx: any) => void} Press */
/** @typedef {{ label: string, open: () => void }} Link */
/**
 * @typedef {{ actions: any, onParent: Press, onState: Press | null, links: Link[] }} Doing
 *   actions: the button Actions, or null; onState: null while the state cannot be changed
 */

/** The object it belongs to and its own name. @param {HeadData} head @param {Press} onParent */
function names({ parent, name }, onParent) {
  const t = tokens();
  if (!parent && !name) return [];
  return [
    h_flex()
      .flex_none()
      .gap(space.inline_sm)
      .items_center()
      .children(
        parent
          ? [
              div()
                .id("head-parent")
                .max_w(200)
                .truncate()
                .text_color(t.muted)
                .cursor_pointer()
                .hover((s) => s.text_color(t.foreground))
                .on_click(onParent)
                .child(parent.label),
              div().text_color(t.muted).child("/"),
            ]
          : [],
      )
      .children(name ? [div().map(type.data).child(name)] : []),
  ];
}

/** @param {HeadData} head @param {Doing} o */
function first(head, { actions, onParent }) {
  return h_flex()
    .id("head-first")
    .min_w(0)
    .gap(space.inline_lg)
    .items_center()
    .children(names(head, onParent))
    .children(head.dot ? [runDot(head.dot.state, { title: head.dot.title })] : [])
    .child(
      div()
        .id("head-title")
        .flex_1()
        .min_w(0)
        .truncate()
        .map(type.page_title)
        .tooltip(head.title)
        .child(head.title),
    )
    .children(actions ? [actions] : []);
}

/** @param {{ label: string, value: string, mono?: boolean, cut?: boolean }} fact cut: where it gets long */
function fact({ label, value, mono, cut }) {
  return h_flex()
    .flex_none()
    .gap(space.inline_sm)
    .items_center()
    .child(div().text_color(tokens().muted).child(label))
    .child(
      div()
        .map(mono ? type.data : type.label_strong)
        .when(Boolean(cut), (el) =>
          el.id(`head-fact-${label.toLowerCase()}`).max_w(320).truncate().tooltip(value),
        )
        .child(value),
    );
}

/** @param {Link} link @param {number} i */
function link({ label, open }, i) {
  const t = tokens();
  return h_flex()
    .id(`head-link-${i}`)
    .flex_none()
    .gap(space.inline_xs)
    .items_center()
    .map(type.label_strong)
    .cursor_pointer()
    .hover((s) => s.text_color(t.accent))
    .on_click(() => open())
    .child(div().border_b(1).border_color(t.muted).child(label))
    .child(svg(icons.external).size(12));
}

/** @param {HeadData} head @param {Doing} o */
function second({ state, facts }, { onState, links }) {
  return h_flex()
    .id("head-second")
    .min_w(0)
    .min_h(row.control_sm)
    .gap(space.group)
    .items_center()
    .map(type.label)
    .children(
      state
        ? [
            pill(state, {
              id: "head-state",
              tone: state,
              ...(onState ? { onClick: onState } : {}),
            }).flex_none(),
          ]
        : [],
    )
    .children(facts.map(fact))
    .child(
      // what does not fit is cut on the right
      h_flex()
        .id("head-links")
        .flex_1()
        .min_w(0)
        .overflow_hidden()
        .gap(space.group)
        .items_center()
        .child(div().flex_1())
        .children(links.map(link)),
    );
}

/** The header; empty without an object. @param {HeadData | null} head @param {Doing} o */
export function headBar(head, o) {
  const t = tokens();
  return v_flex()
    .id("head")
    .size_full()
    .px(space.stack)
    .py(space.inline)
    .gap(space.inline_xs)
    .bg(t.surface)
    .border_b(1)
    .border_color(t.border)
    .map(type.body)
    .text_color(t.foreground)
    .children(head ? [first(head, o), second(head, o)] : []);
}
