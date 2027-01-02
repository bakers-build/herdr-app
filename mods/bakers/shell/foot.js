// shell/foot: the refresh beside Herdr's footer. In a sidebar that is only a rail Herdr's two buttons
// need all of it, and our block would cover them: it is hidden until the sidebar is wide again.
import { layout, run } from "herdr";
import { findNode, treeNarrow } from "../core/herdr.js";

const FOOT = "bakers-refresh";
/** For this long after a command layout() may still tell the state before it, in ms. */
const LAG_MS = 2000;

/** @type {{ shown: boolean, at: number } | null} what was asked for last */
let asked = null;
export function _resetForTests() {
  asked = null;
}

/** A tick: the refresh shows unless the sidebar is a rail. @param {number} [now] */
export function syncFoot(now = Date.now()) {
  const node = findNode(layout(), FOOT);
  if (!node) return;
  const shown = !treeNarrow();
  const is = asked && now - asked.at < LAG_MS ? asked.shown : !node.hidden;
  if (is === shown) return;
  asked = { shown, at: now };
  run(shown ? "layout.show" : "layout.hide", { id: FOOT });
}
