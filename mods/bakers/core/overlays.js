// core/overlays: which overlays of the mod are open. Herdr tells a mod nothing of open overlays, but
// each runs a copy of the mod, and a task of a copy is done once the copy closed (core/signal.js).
import { closeOverlay, props } from "herdr";

/** @typedef {{ id: string, past: boolean, bare: boolean, task: { is_done(): boolean } }} Overlay
 *  past: whether it closes other than by a key: by a press outside, as a menu or the palette does, or to be
 *  opened anew. bare: the one above it closed, and Herdr gave the keyboard to nobody. The task ends only with
 *  the overlay. */

/** @type {Set<Overlay>} */
const open = new Set();
/** @type {string | null} the last one that closed since closedByKey() was last asked, unless on a press
 *  outside it */
let closed = null;
/** @type {Map<string, () => string>} the overlays with a terminal: opens it anew */
const terminals = new Map();

/** Counts the copy while it is open, when it is an overlay's. @param {import("gpui-kit").AsyncContext} cx */
export function countOverlay(cx) {
  const p = props();
  if (!p?.overlay) return;
  open.add({
    id: p.overlay,
    past: false,
    bare: false,
    task: cx.spawn(() => new Promise(() => {})),
  });
}

function opened() {
  const top = [...open].at(-1);
  for (const o of open)
    if (o.task.is_done()) {
      open.delete(o);
      terminals.delete(o.id);
      closed = o.past ? null : o.id;
    }
  const left = [...open];
  const now = left.at(-1);
  if (now && now !== top) now.bare = true;
  return left;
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

/** An overlay with a terminal opened. @param {string} id @param {() => string} again */
export function terminalOpened(id, again) {
  terminals.set(id, again);
}

/** Opens the top overlay anew when it has a terminal and the one above it closed: Herdr gives such a
 *  terminal the keyboard only when its overlay opens. @returns {string | null} the new one's id */
export function raiseTerminal() {
  const top = opened().at(-1);
  const again = top?.bare && terminals.get(top.id);
  if (!top || !again) return null;
  // The other way round the new one would not get the keyboard. The old one did not close by a key.
  top.bare = false;
  top.past = true;
  closeOverlay(top.id);
  const id = again();
  terminals.set(id, again);
  return id;
}

/** Closes the overlays with a terminal: something else came to the front, and the keyboard with it. */
export function closeTerminals() {
  for (const { id } of opened()) if (terminals.has(id)) closeOverlay(id);
}

/** A menu or the palette tells a press outside it. @param {string | undefined} id its overlay */
export function pressedPast(id) {
  for (const o of open) if (o.id === id) o.past = true;
}
