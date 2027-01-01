// ui/components/dot: a round 8 px status dot in a theme tone, where ring draws the hollow one; and the
// dot of a run.
import { div } from "gpui-kit";
import { own, tokens } from "../theme.js";

/** @param {string} tone a theme token (blocked, working, muted, ...) @param {boolean} [ring] */
export function dot(tone, ring = false) {
  const t = tokens();
  const color = t[tone] ?? t.muted;
  return ring
    ? div().size(8).flex_none().rounded_full().border(1).border_color(color)
    : div().size(8).flex_none().rounded_full().bg(color);
}

/** Milliseconds for a ring to grow and come back. Herdr's loop swings, it does not start again. */
const PULSE = 2000;

/** A run's dot, in a box that is as wide as its ring: red and bare when the run needs somebody, green
 *  while it runs, with a ring that grows from it and fades. @param {"running" | "attention"} state
 *  @param {{ title?: string }} [o] title: what it says under the pointer */
export function runDot(state, { title } = {}) {
  const running = state === "running";
  const color = running ? own().run_running : own().run_attention;
  const round = (/** @type {number} */ size) =>
    div().size(size).flex_none().rounded_full().bg(color);
  return div()
    .id(`run-dot-${state}`)
    .relative()
    .w(20)
    .h(16)
    .flex()
    .flex_none()
    .items_center()
    .justify_center()
    .when(running, (el) =>
      el.child(
        div()
          .absolute()
          .inset_0()
          .flex()
          .items_center()
          .justify_center()
          .child(
            round(8)
              .loop("width", { from: 8, to: 16, period: PULSE })
              .loop("height", { from: 8, to: 16, period: PULSE })
              .loop("opacity", { from: 0.5, to: 0, period: PULSE }),
          ),
      ),
    )
    .child(round(running ? 8 : 10))
    .when(Boolean(title), (el) => el.tooltip(title ?? ""));
}
