// ui/components/panel: the grounds a view stands on: the block it fills, an empty one, and what scrolls in it.
import { div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { space, tokens, type } from "../theme.js";

/** An empty surface. */
export const blank = () => div().size_full().bg(tokens().surface);

/**
 * The block a view fills.
 * @param {string} id
 * @param {{ focus?: import("gpui-kit").FocusHandle, onKey?: (e: any, cx: import("gpui-kit").Context) => void,
 *   children: any[] }} o focus: the handle that takes the keyboard on a press; without it nothing is heard
 */
export function panel(id, { focus, onKey, children }) {
  const t = tokens();
  return v_flex()
    .id(id)
    .size_full()
    .min_h(0)
    .bg(t.surface)
    .map(type.body)
    .text_color(t.foreground)
    .when(Boolean(focus), (el) =>
      el
        .track_focus(/** @type {import("gpui-kit").FocusHandle} */ (focus))
        .on_mouse_down("left", () => focus?.focus())
        .on_key_down((e, cx) => onKey?.(e, cx)),
    )
    .children(children);
}

/** How what scrolls is set: rows close together, or a page's sections, which keep their own sides. */
const FORMS = {
  list: {
    around: (/** @type {any} */ el) => el.p(space.inline),
    gap: space.inline_xs,
  },
  sections: {
    around: (/** @type {any} */ el) => el.py(space.group),
    gap: space.part,
  },
};

/** The part of a panel that scrolls. @param {string} id @param {any[]} items @param {keyof typeof FORMS} form */
export function scrolled(id, items, form) {
  const { around, gap } = FORMS[form];
  return (
    v_flex()
      .id(`${id}-scroll`)
      .flex_1()
      .min_h(0)
      .overflow_y_scrollbar()
      .map(around)
      // One column of its own height: children of the scrolling flex would shrink instead.
      .child(v_flex().id(`${id}-content`).flex_none().gap(gap).children(items))
  );
}
