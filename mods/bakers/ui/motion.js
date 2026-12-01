// ui/motion: the spinner speed, the fade and the spring every view shares, and Appear.
import { div } from "gpui-kit";

// One spinner speed everywhere (ms per turn). Herdr draws a spin at about 30 frames a second: at 900 ms
// the arc moves 13 degrees a frame (at 600 ms it was 20, and looked jerky). Herdr's own spinner turns at 900.
export const SPIN_MS = 900;

// Motion: a quick ease-out for fades and a soft spring for moves, as in the web app.
export const FADE = { duration: 180, easing: /** @type {"ease-out"} */ ("ease-out") };
export const SPRING = { response: 320, damping: 0.82 };

// Fades an element in (and lifts it a little) each time its key changes: one frame at opacity 0
// without a transition, so it starts hidden, then the target 1 with a native transition.
export class Appear {
  constructor() {
    /** @type {Map<string, unknown>} */
    this.ready = new Map();
    /** @type {Set<string>} */
    this.pending = new Set();
  }

  // `id`: the wrapper's stable identity; `key`: what it shows (a new key fades in again).
  /** @param {import("gpui-kit").Element} child @param {string} id @param {unknown} key
   *  @param {import("gpui-kit").Context | null | undefined} cx @param {number} [lift] */
  wrap(child, id, key, cx, lift = 0) {
    const ready = this.ready.get(id) === key;
    if (!ready && !this.pending.has(id)) {
      this.pending.add(id);
      /** @param {import("gpui-kit").AsyncContext | null} cx2 */
      const done = (cx2) => {
        this.pending.delete(id);
        this.ready.set(id, key);
        cx2?.notify?.();
      };
      if (cx?.timer?.after) cx.timer.after(16, done);
      else done(null);
    }
    const el = div().id(id).w_full().relative().child(child);
    if (!ready) return el.opacity(0).top(lift);
    return el.opacity(1).top(0).transition("opacity", FADE).spring("top", SPRING);
  }
}
