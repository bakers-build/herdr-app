// core/left: the tabs above an open object's own content, which modules add ("left.tab"), and which of
// them is chosen. A tab is
//   of        the kind of object ("front.object") it belongs to; order sorts them
//   label(id) its words; shown(id) whether there is one now (absent: always)
//   child     the block that shows it, where the kind has a stack "<kind>-body"; without one the
//             kind's own view draws what is chosen
// What is chosen is kept for each kind, so the next object opens on the same tab when it has it.
import { layout, run, shared } from "herdr";
import { front, isDetail } from "./front.js";
import { findNode } from "./herdr.js";
import { all, get } from "./registry.js";
import { leaveTerminal } from "./side.js";
import { share } from "./signal.js";

/** @typedef {{ id: string, of: string, label: (id: string) => string, shown?: (id: string) => boolean, child?: string }} LeftTab */

/** For this long after a switch layout() may still tell the child before it. */
const LAG_MS = 2000;
/** @type {{ child: string, at: number } | null} what Herdr was last asked to show */
let asked = null;

export function _resetForTests() {
  asked = null;
}

/** The tabs of an object. @param {string} kind @param {string} id @returns {LeftTab[]} */
export const leftTabs = (kind, id) =>
  all("left.tab").filter((t) => t.of === kind && (t.shown?.(id) ?? true));

const chosen = () => /** @type {Record<string, string>} */ (shared("bakers.leftTab") ?? {});

/** The tab shown for an object: the one chosen for its kind, else the first. @param {string} kind
 *  @param {string} id @returns {LeftTab | null} */
export function chosenLeft(kind, id) {
  const tabs = leftTabs(kind, id);
  return tabs.find((t) => t.id === chosen()[kind]) ?? tabs[0] ?? null;
}

/** @param {string} kind @param {string} tab */
export function chooseLeft(kind, tab) {
  share("bakers.leftTab", { ...chosen(), [kind]: tab });
  syncLeft();
}

/** The next tab of an object, round and round. @param {string} kind @param {string} id */
export function nextLeft(kind, id) {
  const tabs = leftTabs(kind, id);
  const at = tabs.findIndex((t) => t.id === chosenLeft(kind, id)?.id);
  if (tabs.length) chooseLeft(kind, tabs[(at + 1) % tabs.length].id);
}

/** The block the object in front shows, for a kind with a stack; null without one. */
function wanted() {
  if (!isDetail()) return null;
  const kind = front();
  const id = get("front.object", kind)?.id() ?? null;
  const child = id === null ? null : chosenLeft(kind, id)?.child;
  return child ? { stack: `${kind}-body`, child } : null;
}

/** Whether the object in front shows this block. @param {string} child */
export const leftShows = (child) => wanted()?.child === child;

/** A tick: the stack shows the chosen tab's block; also again when a layout written meanwhile held the
 *  one before. @param {number} [now] */
export function syncLeft(now = Date.now()) {
  const want = wanted();
  const stack = want && findNode(layout(), want.stack);
  if (!want || !stack) return;
  if (stack.active === want.child && asked?.child === want.child) asked = null;
  if (asked ? asked.child === want.child && now - asked.at < LAG_MS : stack.active === want.child)
    return;
  asked = { child: want.child, at: now };
  leaveTerminal(stack, want.child);
  run("layout.select", want);
}
