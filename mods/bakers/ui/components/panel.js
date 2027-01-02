// ui/components/panel: the grounds a view stands on: the block it fills, an empty one, and what scrolls in it.
import { div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { space, tokens, type } from "../theme.js";

/** An empty surface. */
export const blank = () => div().size_full().bg(tokens().surface);

/** @typedef {{ focus?: import("gpui-kit").FocusHandle,
 *   onKey?: (e: any, cx: import("gpui-kit").Context) => void }} Keyboard
 *   focus: the handle that takes the keyboard on a press; without it nothing is heard */

/** An element that takes the keyboard on a press and hears its keys. @template T @param {T} el
 *  @param {Keyboard} o @returns {T} */
export const hears = (el, { focus, onKey }) =>
  focus
    ? /** @type {any} */ (el)
        .track_focus(focus)
        .on_mouse_down("left", () => focus.focus())
        .on_key_down((/** @type {any} */ e, /** @type {any} */ cx) => onKey?.(e, cx))
    : el;

/** The block a view fills. @param {string} id
 *  @param {Keyboard & { ground?: "surface" | "chrome", inset?: boolean, children: any[] }} o inset: with the
 *  sides of a bar too narrow for more than a button */
export function panel(id, { focus, onKey, ground = "surface", inset = false, children }) {
  const t = tokens();
  return v_flex()
    .id(id)
    .size_full()
    .min_h(0)
    .bg(t[ground])
    .map(type.body)
    .text_color(t.foreground)
    .map((el) => hears(el, { focus, onKey }))
    .when(inset, (el) => el.p(space.inline_xs))
    .children(children);
}

/** A few things in the middle of an otherwise empty block. @param {string} id @param {any[]} children */
export function centered(id, children) {
  const t = tokens();
  return v_flex()
    .id(id)
    .size_full()
    .p(space.stack)
    .gap(space.inline)
    .items_center()
    .justify_center()
    .bg(t.surface)
    .map(type.body)
    .text_color(t.foreground)
    .children(children);
}

/** Rows that scroll by themselves, so that the view can bring one into sight.
 *  @param {string} id @param {import("gpui-base").ScrollHandle} scroll @param {any[]} children
 *  @param {{ close?: boolean }} [o] close: to what stands above it */
export const scrollList = (id, scroll, children, { close = false } = {}) =>
  v_flex()
    .id(id)
    .flex_1()
    .min_h(0)
    .p(space.inline)
    .when(close, (el) => el.pt(space.inline_xs))
    .overflow_y_scrollbar()
    .track_scroll(scroll)
    .children(children);

/** How what scrolls is set: a text, rows close together, or a page's sections, which keep their own sides. */
const FORMS = {
  text: {
    around: (/** @type {any} */ el) => el.p(space.stack),
    gap: space.stack,
  },
  list: {
    around: (/** @type {any} */ el) => el.p(space.inline),
    gap: space.inline_xs,
  },
  sections: {
    around: (/** @type {any} */ el) => el.py(space.group),
    gap: space.part,
  },
};

/** The part of a panel that scrolls. @param {string} id @param {any[]} items @param {keyof typeof FORMS} form
 *  @param {import("gpui-base").ScrollHandle | null} [scroll] to bring one of the items into sight: none of them
 *  may shrink then */
export function scrolled(id, items, form, scroll = null) {
  const { around, gap } = FORMS[form];
  const box = v_flex().id(`${id}-scroll`).flex_1().min_h(0).overflow_y_scrollbar().map(around);
  return scroll
    ? box.track_scroll(scroll).gap(gap).children(items)
    : // One column of its own height: children of the scrolling flex would shrink instead.
      box.child(v_flex().id(`${id}-content`).flex_none().gap(gap).children(items));
}
