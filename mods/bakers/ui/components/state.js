// ui/components/state: what a view shows when it has no data to draw: loading, a failure from
// core/errors (offline or failed with Retry), or an empty hint. A view never goes blank.
import { div } from "gpui-kit";
import { h_flex } from "gpui-base";

import { button } from "./button.js";
import { row, space, tokens, type } from "../theme.js";

/** @param {string} text */
export function loading(text) {
  const t = tokens();
  return div().p(space.stack).text_color(t.muted).child(text);
}

/** @param {{ kind: string, message: string, retry: boolean }} failure @param {((e: any, cx: import("gpui-kit").Context) => void) | null} [onRetry] */
export function failureView(failure, onRetry) {
  const t = tokens();
  return h_flex()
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
}
