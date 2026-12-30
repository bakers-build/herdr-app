// core/front: what is in front in the middle: the detail of an open object (a kind a module
// registers as "front.object") or Herdr's own tabs with the user's terminals. All are children of
// the layout's stack "center", so what is hidden goes on running. showDetail() and showTerminals()
// are the only ways to change it; followTerminals() brings the terminals when Herdr showed another
// tab or space by itself. A hidden terminal keeps Herdr's keyboard, so whoever shows a detail has
// it taken (keyboardAsked). Each front has a panel width of its own (syncWidth).
import { focused, layout, panes, run, setShared, shared, spaces } from "herdr";
import { findNode, writingTree } from "./herdr.js";
import { closedByKey, overlayOpen, pressGoesOn } from "./overlays.js";
import { get } from "./registry.js";
import { share } from "./signal.js";

/** @typedef {string} Front a kind, or TERMINALS */
/** @typedef {{ px: number } | { weight: number }} Size */

// Layout ids, stored in layout files: never rename them.
const CENTER = "center";
const MAIN = "main";
const DETAIL = "detail-";
const TERMINALS = "terminals";

/** The stack's child of a front. @param {Front} f */
const childOf = (f) => (f === TERMINALS ? MAIN : DETAIL + f);
/** The panel's size before the user dragged it, beside the middle's weight 2. @param {Front} f
 *  @returns {Size} */
const defaultWidth = (f) =>
  f === TERMINALS ? { px: 368 } : (get("front.object", f)?.width ?? { weight: 1 });

/** For this long after a command layout() may still tell the state before it. */
const LAG_MS = 2000;
/** For this long another tab or space is taken for the answer to the mod's own command. */
const OWN_MS = 1000;
/** A sidebar narrower than this shows no tree (Herdr's own button makes it 44 px). */
const NARROW = 120;
/** The sidebar's width as installed. */
const TREE = 280;

/** @type {{ space: string | null, tab: string | null, terminal: string | null } | null} the last look:
 *  the active tab, and the layout's terminal that had the keyboard; null before it */
let seen = null;
/** Whether a look found no tab yet: the window has just started. */
let waiting = false;
let ownAt = Number.NEGATIVE_INFINITY;
/** @type {(() => boolean | null) | null} a press where Herdr's agents stand, and whether it was theirs;
 *  null while an overlay it closes may still be open */
let pressed = null;
/** Whether the keyboard goes back to the tree or the detail once no overlay is open. */
let owed = false;
/** Whether an open overlay showed a detail whose terminal shall get the keyboard. */
let given = false;
/** Whether the detail was typed into at the last look without an overlay, which takes its keyboard; not
 *  once something else was shown. */
let typed = false;
/** @type {{ id: string | null, tab: string | null, panes: string[] } | null} the overlay that belongs to the
 *  tree, and Herdr's active tab and its panes when it opened */
let trees = null;
/** @type {{ front: Front, at: number, size: Size } | null} whose width the panel has, since when */
let width = null;

export function _resetForTests() {
  seen = null;
  waiting = false;
  ownAt = Number.NEGATIVE_INFINITY;
  pressed = null;
  owed = false;
  given = false;
  typed = false;
  trees = null;
  width = null;
}

const center = () => findNode(layout(), CENTER);

/** What was asked for while layout() may not tell it yet, else null. @returns {Front | null} */
function wish() {
  const w = /** @type {{ front: Front, at: number } | undefined} */ (shared("bakers.front"));
  const now = Date.now();
  return w && (now - w.at < LAG_MS || writingTree(now)) ? w.front : null;
}

/** What is in front. A layout without the stack has only Herdr's terminals. @returns {Front} */
export function front() {
  const stack = center();
  if (!stack) return TERMINALS;
  const asked = wish();
  if (asked) return asked;
  const active = String(stack.active ?? "");
  return active.startsWith(DETAIL) ? active.slice(DETAIL.length) : TERMINALS;
}

/** Whether an open object is in front, not Herdr's tabs. */
export const isDetail = () => front() !== TERMINALS;

/** @param {Front} next @returns {boolean} false without the stack */
function show(next) {
  if (!center()) return false;
  owed = false;
  typed = false;
  trees = null;
  share("bakers.front", { front: next, at: Date.now() });
  run("layout.select", { stack: CENTER, child: childOf(next) });
  return true;
}

const sidebar = () => findNode(layout(), "sidebar");
/** Whether the sidebar is too narrow for the tree. */
export const treeNarrow = () => (sidebar()?.size?.px ?? NARROW) < NARROW;
/** Gives the sidebar the tree's own width. */
export const widenTree = () => run("layout.resize", { id: "sidebar", px: TREE });

/** Whether the sidebar shows the tree, which then takes the keyboard. */
function treeShown() {
  const s = sidebar();
  return Boolean(s && !s.hidden && !treeNarrow());
}

/** Shows the tree and gives it the keyboard. */
export function showTree() {
  typed = false;
  if (sidebar()?.hidden) run("layout.show", { id: "sidebar" });
  if (treeNarrow()) widenTree();
  share("bakers.keyboard", { by: "tree", at: Date.now() });
}

/** @param {boolean} form whether its edit form had the keyboard, which then gets it */
const askDetail = (form) => share("bakers.keyboard", { by: "detail", form, at: Date.now() });

/** Has the tree, or the detail without it, take the keyboard. */
export function askKeyboard() {
  if (treeShown()) share("bakers.keyboard", { by: "tree", at: Date.now() });
  else askDetail(typed);
}

/** Has the tree or the detail take the keyboard a hidden terminal may still have; while an overlay
 *  of the mod is open that has it, and returnKeyboard follows. */
export function giveBackKeyboard() {
  owed = true;
  returnKeyboard();
}

/** An overlay of the tree's own, such as its filter: closed by a key it gives the tree the keyboard,
 *  whatever is in front, unless something else was brought there meanwhile. @param {string | null} id */
export function treeOverlay(id) {
  const { tab } = look();
  trees = { id, tab, panes: panesOf(tab) };
}

/** @param {string | null} tab */
const panesOf = (tab) =>
  panes()
    .filter((p) => p.tab === tab)
    .map((p) => p.pane);

/** Whether a tab or a pane was opened or chosen since the tree's overlay opened, which then has the
 *  keyboard; not when the tab of then is only gone. */
function leftTree() {
  if (!trees) return false;
  const { tab, panes: before } = trees;
  const now = look().tab;
  if (now !== tab) return spaces().some((s) => s.tabs.some((t) => t.id === tab));
  return panesOf(now).some((p) => !before.includes(p));
}

/** A tick: gives back the keyboard owed, or the one an overlay had that closed, which Herdr gives nobody;
 *  not when something else has it or is to get it by now. */
export function returnKeyboard() {
  if (overlayOpen()) return;
  const now = get("front.object", front())?.typing?.() ?? null;
  const had = typed && now !== null; // a form saved meanwhile is gone
  typed = Boolean(now);
  const closed = closedByKey();
  const ofTree = closed !== null && closed === trees?.id && !leftTree();
  const left = closed !== null && !given && !focusedBlock();
  given = false;
  if (!owed && !left && !ofTree) return;
  owed = false;
  if ((!isDetail() && !ofTree) || shared("bakers.focus")) return;
  if ((had || typed) && !ofTree) askDetail(true);
  else askKeyboard();
}

/** Who shall take the keyboard from the hidden terminal, and since when; null when nobody.
 *  @returns {{ by: "tree" | "detail", form?: boolean, at: number } | null} */
export const keyboardAsked = () => /** @type {any} */ (shared("bakers.keyboard")) ?? null;

/** Shows an open object. Without `keyboard` something else takes it, such as the object's terminal.
 *  @param {string} kind @param {{ keyboard?: boolean }} [opts] */
export function showDetail(kind, { keyboard = true } = {}) {
  if (!show(kind)) return;
  share("bakers.detail", kind);
  given = !keyboard && overlayOpen();
  if (keyboard) askKeyboard();
  else share("bakers.keyboard", null);
}

/** Shows Herdr's tabs and gives the active one the keyboard. */
export function showTerminals() {
  if (!show(TERMINALS)) return;
  share("bakers.keyboard", null);
  const { tab } = look();
  const mine = panes().filter((p) => p.tab === tab);
  const pane = mine.find((p) => p.focused) ?? mine[0];
  if (pane) run("pane.focus", { pane: pane.pane });
}

/** The terminal block of the layout, not a pane of a tab, that has the keyboard. */
export function focusedBlock() {
  const f = focused();
  return f && f.pane == null ? (f.terminal ?? null) : null;
}

/** The active space, its active tab and the layout's terminal with the keyboard. */
function look() {
  const space = spaces().find((s) => s.active);
  const tab = space?.tabs.find((t) => t.active)?.id ?? null;
  return { space: space?.id ?? null, tab, terminal: focusedBlock() };
}

/** Runs a `tab.*` or `space.*` command of the mod's own that shall not bring the terminals.
 *  @param {string} name @param {Record<string, unknown>} args */
export function ownRun(name, args) {
  ownAt = Date.now();
  run(name, args);
}

/** How many spaces are remembered, the newest. */
const SPACES = 500;

/** Remembers Herdr's spaces over a restart, also those not there now, and tells whether this
 *  one was made since: not when none was ever remembered. @param {string | null} id */
function noteSpaces(id) {
  const known = /** @type {string[] | undefined} */ (shared("bakers.spaces"));
  const now = spaces().map((s) => s.id);
  const more = now.filter((s) => !known?.includes(s));
  if (more.length) setShared("bakers.spaces", [...(known ?? []), ...more].slice(-SPACES));
  return known !== undefined && id !== null && !known.includes(id);
}

/** A tick: another tab or space, or a press on an agent, brings the terminals to the front. A tab
 *  that is only gone (its program exited) does not; when Herdr then gave the keyboard to another one,
 *  it goes back to the terminal beside the detail that had it, else to the tree or the detail.
 *  @param {number} [now] */
export function followTerminals(now = Date.now()) {
  const before = seen;
  const next = look();
  // A window just started has no spaces yet, or one without its tab; the first tab that comes is no
  // change of the user's, unless its space is new.
  if (!before && !next.tab) {
    waiting = true;
    return;
  }
  seen = next;
  const made = noteSpaces(next.space);
  if (!before && waiting && made) {
    if (isDetail()) showTerminals();
    return;
  }
  if (!before && isDetail()) giveBackKeyboard(); // Herdr gives it to the hidden terminal
  const theirs = pressed?.();
  const agent = theirs && focused()?.pane != null;
  if (theirs !== null) pressed = null;
  if (!before || front() === TERMINALS) return;
  if (agent) return showTerminals();
  if (before.space === seen.space && before.tab === seen.tab) return;
  const there = spaces().some((s) => s.tabs.some((t) => t.id === before.tab));
  if (!before.tab || there) {
    if (seen.tab && now - ownAt >= OWN_MS) showTerminals();
  } else if (focused()?.pane == null) return;
  else if (before.terminal) run("pane.focus", { terminal: before.terminal });
  else askKeyboard();
}

/** How high Herdr's agents stand below the tree, by the weights of both: the sidebar's foot is not
 *  theirs. @param {number} tree the tree's height */
function agentsHeight(tree) {
  const weight = (/** @type {string} */ id) => findNode(layout(), id)?.size?.weight;
  const [spaces, agents] = [weight("spaces"), weight("agents")];
  return spaces && agents ? (tree * agents) / spaces : Number.POSITIVE_INFINITY;
}

/**
 * A press outside the tree: below it stand Herdr's agents. Herdr tells no change for the agent whose
 * pane had the keyboard last, so its press is known only by its place. A press an overlay of the mod
 * took is none: the overlay may lie over the agents.
 * @param {{ position: { x: number, y: number }, bounds?: { x: number, y: number, width: number, height: number } }} e
 */
export function pressedOutside({ position, bounds }) {
  if (!bounds) return;
  const below = position.y - bounds.y - bounds.height;
  const there =
    below > 0 && below <= agentsHeight(bounds.height) && position.x < bounds.x + bounds.width;
  pressed = there ? pressGoesOn() : null;
}

/** The middle's weight as installed: a kept weight is the panel's beside it. */
const MIDDLE = 2;
/** The middle's weight in a tree: Herdr changes it too when the divider is dragged. @param {any} tree */
const middleOf = (tree) => findNode(tree, CENTER)?.size?.weight ?? MIDDLE;

/** The panel's size in a tree as it is kept. @param {any} tree @returns {Size} */
function sizeIn(tree) {
  const size = findNode(tree, "panel")?.size;
  if (size?.px != null) return { px: size.px };
  return { weight: Math.round((((size?.weight ?? 1) * MIDDLE) / middleOf(tree)) * 1000) / 1000 };
}

/** A kept size as a tree takes it. @param {Size} size @param {any} tree @returns {Size} */
const sizeFor = (size, tree) =>
  "px" in size ? { px: size.px } : { weight: (size.weight * middleOf(tree)) / MIDDLE };

/** @param {Size} size a kept one */
const resizePanel = (size) => run("layout.resize", { id: "panel", ...sizeFor(size, layout()) });

const widths = () => /** @type {Partial<Record<Front, Size>>} */ (shared("bakers.widths") ?? {});

/** A tick: gives the panel the width of what is in front and keeps the one the user dragged. The
 *  first look takes what the layout has. @param {number} [now] */
export function syncWidth(now = Date.now()) {
  const panel = center() && findNode(layout(), "panel");
  if (!panel) return;
  const at = front();
  const size = sizeIn(layout());
  if (width && width.front !== at) {
    width = { front: at, at: now, size: widths()[at] ?? defaultWidth(at) };
    // Also when layout() tells that size already: it may still tell it from before.
    resizePanel(width.size);
    return;
  }
  if (width && now - width.at < LAG_MS) return;
  width = { front: at, at: Number.NEGATIVE_INFINITY, size };
  if (JSON.stringify(widths()[at]) !== JSON.stringify(size))
    setShared("bakers.widths", { ...widths(), [at]: size });
}

/** Puts what is in front and its width into a tree copied from layout(), which may be from before
 *  they were asked for. @param {any} tree changed in place */
export function asWanted(tree) {
  const asked = wish();
  const stack = findNode(tree, CENTER);
  if (asked && stack) stack.active = childOf(asked);
  const panel = findNode(tree, "panel");
  if (panel && stack && width && Date.now() - width.at < LAG_MS)
    panel.size = sizeFor(width.size, tree);
}

/** Asks again for the front and its width when they changed after `since`: a tree copied before then
 *  landed later. @param {number} since */
export function putBack(since) {
  const w = /** @type {{ front: Front, at: number } | undefined} */ (shared("bakers.front"));
  if (w && w.at >= since) run("layout.select", { stack: CENTER, child: childOf(w.front) });
  if (width && width.at >= since) resizePanel(width.size);
}
