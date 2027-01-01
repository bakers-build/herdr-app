// ui/components/dot: a round 8 px status dot in a theme tone, where ring draws the hollow one; and the
// mark of a run's status, which each has a shape of its own: color alone tells nothing.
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

/** @typedef {import("../../core/side.js").RowDot["state"]} State */
/** @typedef {import("gpui-kit").Color} Color */

/** @param {number} size @param {Color} color */
const disc = (size, color) => div().size(size).flex_none().rounded_full().bg(color);

/** @param {number} size @param {number} line @param {Color} color */
const ring = (size, line, color) =>
  div().size(size).flex_none().rounded_full().border(line).border_color(color);

/** Parts side by side, spread over the width. @param {number} width @param {any[]} parts */
const spread = (width, parts) =>
  div().w(width).flex().flex_none().items_center().justify_between().children(parts);

const centered = () => div().flex().items_center().justify_center();

/** What each status draws. @type {Record<State, () => any[]>} */
const MARKS = {
  blocked: () => [disc(10, own().run_attention)],
  waiting: () => {
    const bar = () => div().w(3).h(10).flex_none().bg(own().run_waiting);
    return [spread(9, [bar(), bar()])];
  },
  unknown: () => [ring(10, 2, tokens().muted)],
  working: () => {
    const green = own().run_running;
    const growing = disc(8, green)
      .loop("width", { from: 8, to: 16, period: PULSE })
      .loop("height", { from: 8, to: 16, period: PULSE })
      .loop("opacity", { from: 0.5, to: 0, period: PULSE });
    return [centered().absolute().inset_0().child(growing), disc(8, green)];
  },
  starting: () => {
    const point = () => disc(3, tokens().muted);
    return [spread(13, [point(), point(), point()])];
  },
  idle: () => {
    const green = own().run_running;
    return [ring(10, 1, green).flex().items_center().justify_center().child(disc(4, green))];
  },
};

/** The mark of a run's status, in a box as wide as the ring that grows while it works.
 *  @param {State} state @param {{ title?: string }} [o] title: what it says under the pointer */
export function runDot(state, { title } = {}) {
  return centered()
    .id(`run-dot-${state}`)
    .relative()
    .w(20)
    .h(16)
    .flex_none()
    .children(MARKS[state]())
    .when(Boolean(title), (el) => el.tooltip(title ?? "").accessibility_label(title ?? ""));
}
