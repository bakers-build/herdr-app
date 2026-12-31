// ui/keyboard: the late keyboard claim of popups, dialogs and the palette. An overlay's claims in
// init and on its first layout can both come before it holds the keyboard (the first one after a
// Herdr start or after R), and Esc then goes elsewhere. Herdr's picker claims once more after
// 600 ms; the mod's overlays do the same. And the keyboard a hidden terminal still has when a detail
// comes to the front: the tree or the detail takes it.

import { keyboardAsked, openedSince, standing } from "../core/keyboard.js";

/** An older wish is of no use any more: it is stored, so one from before a restart may still be there. */
const WISH_MS = 5000;

/** Takes the keyboard once each time `by` is asked to (core/keyboard.js).
 *  @param {"tree" | "detail"} by @returns {(handle: { focus(): void }, form?: { focus(): void }) => void}
 *  form: what takes it instead when the open edit form had it */
export function keyboardTaker(by) {
  /** @type {number | null} */
  let done = null;
  return (handle, form) => {
    const asked = keyboardAsked();
    if (asked?.by !== by || asked.at === done || Date.now() - asked.at > WISH_MS) return;
    done = asked.at;
    (asked.form && form ? form : handle).focus();
  };
}

/** When an overlay takes the keyboard again after opening, as Herdr's picker does. */
const REFOCUS_MS = 600;

/** Calls `take` once, REFOCUS_MS after now, unless a tab or a pane was opened or chosen since, which then
 *  has the keyboard (rule K16 in docs/architecture.md); `take` decides whether the claim still applies.
 *  @param {{ timer: { after(ms: number, fn: () => void): unknown } }} cx @param {() => void} take */
export function claimLater(cx, take) {
  const then = standing();
  cx.timer.after(REFOCUS_MS, () => {
    if (!openedSince(then, standing())) take();
  });
}
