// core/back: coming back to the window asks the server what changed since the last number, as after a signal:
// a change made on the web signals nothing. Only the change from inactive to active counts, never the clock.
import { window } from "herdr";
import { written } from "./stale.js";

/** A return this soon after the last question asks none, in ms; it is not made up for. */
const REST_MS = 10_000;

/** Whether the window was active at the last look; null before the first. @type {boolean | null} */
let was = null;
/** When a return last asked. @type {number | null} */
let asked = null;

export function _resetForTests() {
  was = null;
  asked = null;
}

/** A tick. @param {number} [now] */
export function lookBack(now = Date.now()) {
  const active = window()?.active;
  if (active === undefined) return; // no window: nothing is known
  const returned = active && was === false;
  was = active;
  if (!returned || (asked !== null && now - asked < REST_MS)) return;
  asked = now;
  written();
}
