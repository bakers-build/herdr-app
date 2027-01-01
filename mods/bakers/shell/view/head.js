// shell/view/head: the header over the middle and the panel (block detail-head): what the open object is,
// as its kind tells it (front.object, head and actions; core/side.js), with its Actions menu.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { perform } from "../../core/actions.js";
import { isDetail } from "../../core/front.js";
import { headOf, menuOf } from "../../core/side.js";
import { follow, poll } from "../../core/signal.js";
import { actionsButton, actionsOpen } from "../../ui/components/actions-button.js";
import { runDot } from "../../ui/components/dot.js";
import { pill } from "../../ui/components/pill.js";
import { canOpen, openUrl } from "../../ui/open-url.js";
import { icons, row, space, tokens, type } from "../../ui/theme.js";

/** What the header shows; null with Herdr's terminals in front. */
const shown = () => (isDetail() ? headOf() : null);

/** @param {any[]} action */
const does = (action) => (/** @type {unknown} */ _e, /** @type {any} */ cx) =>
  void perform(action, cx);

/** The project it belongs to and its own name. @param {import("../../core/side.js").Head} head */
function names({ parent, name }) {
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
                .on_click(does(parent.action))
                .child(parent.label),
              div().text_color(t.muted).child("/"),
            ]
          : [],
      )
      .children(name ? [div().map(type.data).child(name)] : []),
  ];
}

/** @param {import("../../core/side.js").Head} head */
function first(head) {
  const button = actionsButton(menuOf);
  return h_flex()
    .id("head-first")
    .min_w(0)
    .gap(space.inline_lg)
    .items_center()
    .children(names(head))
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
    .children(button ? [button] : []);
}

/** @param {{ label: string, value: string, mono?: boolean }} fact */
function fact({ label, value, mono }) {
  return h_flex()
    .flex_none()
    .gap(space.inline_sm)
    .items_center()
    .child(div().text_color(tokens().muted).child(label))
    .child(
      div()
        .map(mono ? type.data_plain : type.label_strong)
        .child(value),
    );
}

/** @param {{ label: string, url: string }} link @param {number} i */
function link({ label, url }, i) {
  const t = tokens();
  return h_flex()
    .id(`head-link-${i}`)
    .flex_none()
    .gap(space.inline_xs)
    .items_center()
    .map(type.label_strong)
    .cursor_pointer()
    .hover((s) => s.text_color(t.accent))
    .on_click(() => openUrl(url))
    .child(div().border_b(1).border_color(t.muted).child(label))
    .child(svg(icons.external).size(12));
}

/** @param {import("../../core/side.js").Head} head */
function second({ state, stateAction, facts, links }) {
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
              ...(stateAction ? { onClick: does(stateAction) } : {}),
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
        .children(links.filter((l) => canOpen(l.url)).map(link)),
    );
}

export default class Head {
  /** @param {unknown} _props @param {import("gpui-kit").AsyncContext} cx */
  init(_props, cx) {
    follow(cx);
    // a run's terminal comes and goes, and so does the menu
    poll(cx, () => [shown(), isDetail() ? menuOf().length : 0, actionsOpen()]);
  }

  render() {
    const t = tokens();
    const head = shown();
    const root = v_flex()
      .id("head")
      .size_full()
      .px(space.stack)
      .py(space.inline)
      .gap(space.inline_xs)
      .bg(t.surface)
      .border_b(1)
      .border_color(t.border)
      .map(type.body)
      .text_color(t.foreground);
    return head ? root.child(first(head)).child(second(head)) : root;
  }
}
