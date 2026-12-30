// core/overlays: whether an overlay of the mod is open. Herdr tells a mod nothing of open overlays, but
// each runs a copy of the mod, and a task of a copy is done once the copy closed (core/signal.js).
import { props } from "herdr";

/** @type {Set<{ is_done(): boolean }>} a task per open overlay, which ends only with it */
const open = new Set();

/** Counts the copy while it is open, when it is an overlay's. @param {import("gpui-kit").AsyncContext} cx */
export function countOverlay(cx) {
  if (props()?.overlay) open.add(cx.spawn(() => new Promise(() => {})));
}

/** Whether an overlay of the mod is open. */
export function overlayOpen() {
  for (const task of open) if (task.is_done()) open.delete(task);
  return open.size > 0;
}
