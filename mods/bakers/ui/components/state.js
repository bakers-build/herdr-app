// ui/components/state: what a view shows when it has no data to draw: loading, a failure from
// core/errors (offline or failed with Retry), or an empty hint. A view never goes blank.
import { div } from "gpui-kit";
import { h_flex } from "gpui-base";

import { button } from "./button.js";
import { row, space, tokens, type } from "../theme.js";

/** What stands where no view has the route's name. */
export const unknownView = () => div().child("bakers: unknown view");

/** @param {string} text */
export function loading(text) {
  const t = tokens();
  return div().p(space.stack).text_color(t.muted).child(text);
}

/**
 * @param {{ kind: string, message: string, retry: boolean }} failure
 * @param {((e: any, cx: import("gpui-kit").Context) => void) | null} [onRetry]
 * @param {{ id?: string, inset?: boolean }} [o] id: the name of one that stands for a part of the view;
 *   inset: as far from the sides as a page's sections
 */
export function failureView(failure, onRetry, { id, inset = false } = {}) {
  const t = tokens();
  const el = h_flex()
    .id("failure")
    .gap(space.inline)
    .items_center()
    .px(space.stack)
    .py(space.group)
    .map(type.body)
    .text_color(t.blocked)
    .child(div().child(failure.message))
    .when(Boolean(failure.retry && onRetry), (el) =>
      el.child(button("retry", "Retry", onRetry ?? null, { h: row.control_sm })),
    );
  const named = id ? div().id(id).child(el) : el;
  return inset ? div().px(space.group).child(named) : named;
}
