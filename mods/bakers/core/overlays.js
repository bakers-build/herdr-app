// core/overlays: which overlays of the mod are open. Herdr tells a mod nothing of open overlays, but
// each runs a copy of the mod, and a task of a copy is done once the copy closed (core/signal.js).
import { props } from "herdr";
import { get } from "./registry.js";

/** @typedef {{ id: string, light: boolean, past: number, task: { is_done(): boolean } }} Overlay
 *  light: a menu or the palette, which a press outside closes and which keeps nothing back; past:
 *  when such a press was. The task ends only with the overlay. */

/** @type {Set<Overlay>} */
const open = new Set();
/** @type {string | null} the last one that closed since closedByKey() was last asked, unless on a press
 *  outside it */
let closed = null;
/** One press reaches every copy within this time. */
const PRESS_MS = 100;
/** For this long an overlay may stay open after the press that closes it: two ticks. */
const CLOSE_MS = 500;

/** Counts the copy while it is open, when it is an overlay's. @param {import("gpui-kit").AsyncContext} cx */
export function countOverlay(cx) {
  const p = props();
  if (!p?.overlay) return;
  const kind = get("route", p.view)?.open?.kind;
  open.add({
    id: p.overlay,
    light: kind === "popup" || kind === "window",
    past: Number.NEGATIVE_INFINITY,
    task: cx.spawn(() => new Promise(() => {})),
  });
}

function opened() {
  for (const o of open)
    if (o.task.is_done()) {
      open.delete(o);
      closed = o.past === Number.NEGATIVE_INFINITY ? o.id : null;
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

/** A menu or the palette tells a press outside it. @param {string | undefined} id its overlay */
export function pressedPast(id) {
  for (const o of open) if (o.id === id) o.past = Date.now();
}

/** Whose a press outside the tree is, to be asked on a later tick: true when no overlay took it, so
 *  each open one was a menu or the palette, lay elsewhere and closed on it;
 *  null while such a one may still close.
 *  @returns {() => boolean | null} */
export function pressGoesOn() {
  const at = Date.now();
  const over = opened();
  return () => {
    if (!over.every((o) => o.light && Math.abs(o.past - at) <= PRESS_MS)) return false;
    if (over.every((o) => o.task.is_done())) return true;
    return Date.now() - at < CLOSE_MS ? null : false;
  };
}
