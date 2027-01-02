// core/escape: Esc while a terminal stands in an overlay (core/router.js openTerminal). Herdr gives an
// overlay with a terminal no key context of its own, so Esc would go to the agent: while such an overlay
// is open Esc is bound to close it. Herdr cannot take a binding back, and this one would take Esc from its
// own tabs too, so when the last overlay closes a second one hands Esc back to the terminal. Until the
// first overlay nothing is bound. `!Input` leaves the find bar its own Esc.
import { keys, notify, run } from "herdr";

const ESCAPE = "escape";
const WHERE = "Terminal && !Input";
const CLOSE = "overlay.close";
const SEND = "terminal.send_key:escape";

/** @type {Set<string>} the open overlays that hold Esc */
const held = new Set();
/** Whether Esc is bound to close the overlay; not when Herdr refused. */
let closes = true;

export function _resetForTests() {
  held.clear();
  closes = true;
}

/** @param {{ bind_keys(b: { keystroke: string, action: string, context: string }[]): unknown }} cx
 *  @param {string} action @returns {string | null} why Herdr refused */
function bind(cx, action) {
  try {
    cx.bind_keys([{ keystroke: ESCAPE, action, context: WHERE }]);
    return null;
  } catch (/** @type {any} */ e) {
    return String(e?.message ?? e);
  }
}

/** What Esc does in a terminal without an overlay: what the user bound in keys.json, else it goes to the
 *  program. */
const own = () => keys().find((k) => k.section === "terminal" && k.keys === ESCAPE)?.action ?? SEND;

/** An overlay with a terminal opened: Esc closes it. @param {any} cx @param {string} id the overlay's */
export function holdEscape(cx, id) {
  const first = held.size === 0;
  held.add(id);
  if (first) closes = bind(cx, CLOSE) === null;
}

/** It closed: after the last one Esc is the terminal's again. @param {any} cx @param {string} id */
export function releaseEscape(cx, id) {
  if (!held.delete(id) || held.size || !closes) return;
  const reason = bind(cx, own());
  if (reason) notify({ title: "Esc does not reach the agents", body: reason, level: "error" });
}

/** Whether Esc closes the overlay; else it goes to the agent. */
export const escapeCloses = () => closes;

/** Sends Esc to the terminal in the overlay. @param {string} terminal */
export const sendEscape = (terminal) => run("terminal.send_key", { keys: ESCAPE, terminal });
