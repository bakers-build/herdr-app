// core/overlays: which overlays of the mod are open. Herdr tells a mod nothing of open overlays, but
// each runs a copy of the mod, and a task of a copy is done once the copy closed (core/signal.js).
import { closeOverlay, props } from "herdr";

/** @typedef {{ id: string, past: boolean, task: { is_done(): boolean } }} Overlay
 *  past: whether it closes other than by a key: by a press outside, as a menu or the palette does, or by the mod. The task ends only with the
 *  overlay. */

/** @type {Set<Overlay>} */
const open = new Set();
/** @type {string | null} the last one that closed since closedByKey() was last asked, unless on a press
 *  outside it */
let closed = null;
/** @type {string | null} the overlay with a terminal; one at most, as it closes when another overlay opens */
let terminal = null;

/** Counts the copy while it is open, when it is an overlay's. @param {import("gpui-kit").AsyncContext} cx */
export function countOverlay(cx) {
  const p = props();
  if (!p?.overlay) return;
  open.add({
    id: p.overlay,
    past: false,
    task: cx.spawn(() => new Promise(() => {})),
  });
}

function opened() {
  for (const o of open)
    if (o.task.is_done()) {
      open.delete(o);
      if (o.id === terminal) terminal = null;
      closed = o.past ? null : o.id;
    }
  return [...open];
}

/** Whether an overlay of the mod is open. */
export const overlayOpen = () => opened().length > 0;
/** Whether this one is. @param {string} id as openOverlay gave it */
export const isOpen = (id) => opened().some((o) => o.id === id);

/** The last overlay that closed since this was last asked, by a key or a choice in it, else null: a press
 *  outside puts the keyboard somewhere itself. */
export function closedByKey() {
  if (overlayOpen()) return null;
  const was = closed;
  closed = null;
  return was;
}

/** Whether one closed that way and closedByKey() has not told it yet. */
export const closedUntold = () => opened().length === 0 && closed !== null;

/** An overlay with a terminal opened. @param {string} id */
export function terminalOpened(id) {
  terminal = id;
}

/** Whether an overlay with a terminal is open, and not told to close. */
export function terminalOpen() {
  opened(); // forgets one that closed by itself
  return terminal !== null;
}

/** Closes the overlay with a terminal: something else opens or came to the front, and the keyboard with it. */
export function closeTerminal() {
  if (!terminalOpen()) return;
  closeOverlay(/** @type {string} */ (terminal));
  terminal = null;
}

/** A menu or the palette tells a press outside it. @param {string | undefined} id its overlay */
export function pressedPast(id) {
  for (const o of open) if (o.id === id) o.past = true;
}
