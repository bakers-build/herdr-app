// core/keyboard: the one place that decides who gets the keyboard. The rules are K1 to K19 in
// docs/architecture.md, "The keyboard"; each has a test named after it. A hidden terminal keeps Herdr's
// keyboard, and after an overlay Herdr gives it to nobody, so it has to be given. The others only report
// what happened: core/front.js what is shown, core/areas.js which terminals are on screen,
// core/overlays.js which overlay closed and how. Some of it gives the keyboard at once (K7 to K16; at K17 Herdr does), the
// rest is decided on a tick (K1 to K6, K18).
//
// The mod's own views take it themselves (ui/keyboard.js), as `bakers.keyboard` tells them.
import { focused, layout, panes, run, setShared, shared, spaces } from "herdr";
import { onScreen, treeShown } from "./herdr.js";
import {
  closedByKey,
  closedUntold,
  closeTerminal,
  overlayOpen,
  pressedPast,
  terminalOpen,
  terminalOpened,
} from "./overlays.js";
import { share } from "./signal.js";

/** Herdr's active tab and its panes. @typedef {{ tab: string | null, panes: string[] }} Standing */
/** A view of the mod that can have the keyboard: whether it has it, and whether it is on screen.
 *  @typedef {{ has: () => boolean, shown: () => boolean }} Holder */
/**
 * next: who had the keyboard, or is to have it, under an overlay: "object" the tree or the detail,
 * "nobody" when something else is to have it, such as the object's terminal.
 * due: it must be given, also without an overlay having closed. over: the overlay that belongs to the
 * tree, and what stood when it opened. large: the overlay with a terminal, its id null
 * once another one opened in its place; to: what had the keyboard before it.
 * @typedef {Standing & { id: string | null, to: Give }} Large
 * @typedef {{ next: "object" | "nobody", due: boolean, over: (Standing & { id: string | null }) | null, large: Large | null }} Keyboard
 */
/**
 * One reading of Herdr. open: an overlay of the mod is open; closed: the one a key closed since the
 * last look; detail: an object is in front; block: the terminal beside it that has it; awaited: a terminal is to get it;
 * shown: what is to get it after `large` is on screen; tabs: those of every space.
 * @typedef {Standing & { open: boolean, closed: string | null, detail: boolean, block: string | null, awaited: boolean, shown: boolean, tabs: string[] }} Look
 */
/** Who gets it: "object", a view of the mod by its name or a terminal.
 *  @typedef {string | { terminal: string } | null} Give */

/** @returns {Keyboard} */
const nothing = () => ({ next: "object", due: false, over: null, large: null });
let state = nothing();
/** What had the keyboard before the overlays that are open. @type {Give} */
let before = null;
/** @type {Map<string, Holder>} by the name each takes it as */
const holders = new Map();

/** A terminal not shown within this time does not get the keyboard any more. */
const WAIT_MS = 5000;

export function _resetForTests() {
  state = nothing();
  before = null;
  holders.clear();
}

/** Whether a tab or a pane was opened or chosen since; not when the tab of then is only gone, or Herdr
 *  tells its panes only now, after a start.
 *  @param {Standing} then @param {Standing & { tabs: string[] }} now */
export function openedSince(then, now) {
  if (now.tab !== then.tab) return then.tab !== null && now.tabs.includes(then.tab);
  return then.panes.length > 0 && now.panes.some((p) => !then.panes.includes(p));
}

/** K18, after an overlay with a terminal: undefined leaves it to K4 to K6.
 *  @param {Large} large @param {Look} look @returns {Give | undefined} */
function giveAfter(large, look) {
  if (look.awaited || openedSince(large, look)) return null;
  return look.shown && large.to !== null ? large.to : undefined;
}

/** @param {Keyboard} state @param {Look} look @returns {Give} */
function giveTo({ next, due, over, large }, look) {
  if (large && look.closed !== null && (large.id ?? look.closed) === look.closed) {
    const after = giveAfter(large, look);
    if (after !== undefined) return after;
  }
  const ofTree = look.closed !== null && look.closed === over?.id && !openedSince(over, look);
  if (ofTree && !look.awaited) return "tree"; // K2
  if (look.awaited || !look.detail) return null; // K3
  const left = look.closed !== null && next !== "nobody" && !look.block;
  return due || left ? "object" : null; // K4, K5, else K6
}

/** What a tick does: K18 after an overlay with a terminal, else the first of the rules K1 to K6 that fits.
 *  @param {Keyboard} state @param {Look} look
 *  @returns {{ state: Keyboard, give: Give }} */
export function decide(state, look) {
  if (look.open) return { state, give: null }; // K1
  const gone = (/** @type {{ id: string | null } | null} */ o) =>
    look.closed !== null && look.closed === o?.id;
  return {
    state: {
      next: "object",
      due: false,
      over: gone(state.over) ? null : state.over,
      large: gone(state.large) || state.large?.id === null ? null : state.large,
    },
    give: giveTo(state, look),
  };
}

/** What stands in Herdr's terminals now. */
export function standing() {
  const all = spaces();
  const tab = all.find((s) => s.active)?.tabs.find((t) => t.active)?.id ?? null;
  const mine = panes().filter((p) => p.tab === tab);
  return {
    tab,
    tabs: all.flatMap((s) => s.tabs.map((t) => t.id)),
    panes: mine.map((p) => p.pane),
  };
}

/** The terminal block of the layout, not a pane of a tab, that has the keyboard. Herdr tells an overlay's
 *  terminal the same way, though it may stand in the layout too. */
export function focusedBlock() {
  if (terminalOpen()) return null;
  const f = focused();
  return f && f.pane == null ? (f.terminal ?? null) : null;
}

/** Who takes the keyboard itself: a view of the mod, by its name. @typedef {string} Taker */

/** Who shall take the keyboard from the hidden terminal, and since when; null when nobody.
 *  @returns {{ by: Taker, at: number } | null} */
export const keyboardAsked = () => /** @type {any} */ (shared("bakers.keyboard")) ?? null;

/** @param {Taker} by */
const ask = (by) => share("bakers.keyboard", { by, at: Date.now() });

/** The object gets the keyboard: the tree, or the detail without it (K7, K14, K15). */
export const giveObject = () => ask(treeShown() ? "tree" : "detail");

/** The tree was asked for and is shown (K10). */
export function giveTree() {
  if (state.large) state = { ...state, large: { ...state.large, to: "tree" } }; // not what had it before
  closeTerminal();
  ask("tree");
}

/** Has a pane or a terminal of the layout that is on screen take the keyboard (K9, K15, K18).
 *  @param {{ pane: string } | { terminal: string }} target */
export const focusPane = (target) => run("pane.focus", target);

/** What an overlay that closed by now left, or was due, gives way to a terminal, also when that shows
 *  before the next tick: Herdr may tell its focus only later. */
function giveWay() {
  state = { ...state, large: null };
  if (overlayOpen()) return;
  closedByKey();
  state = { ...state, next: "object", due: false };
}

/** A terminal beside the detail shall have the keyboard as soon as it is on screen (K11, K12).
 *  @param {string} terminal @param {number} now */
export function awaitTerminal(terminal, now) {
  setShared("bakers.focus", { terminal, at: now });
  giveWay();
}

/** Which terminals are on screen: Herdr focuses only a visible one, so the awaited one gets the keyboard
 *  now, or not any more once it took too long (K11). @param {Set<string>} shown @param {number} now */
export function terminalsOnScreen(shown, now) {
  const wish = /** @type {{ terminal: string, at: number } | null} */ (shared("bakers.focus"));
  if (!wish) return;
  giveWay();
  const late = now - wish.at > WAIT_MS;
  if (!late && !shown.has(wish.terminal)) return;
  if (!late) focusPane({ terminal: wish.terminal });
  setShared("bakers.focus", null);
}

/** Herdr refused these terminals (K13). @param {string[]} terminals
 *  @returns {boolean} whether the awaited one was among them, which then is not awaited any more */
export function dropAwaited(terminals) {
  const wish = /** @type {{ terminal: string } | null} */ (shared("bakers.focus"));
  if (!wish || !terminals.includes(wish.terminal)) return false;
  setShared("bakers.focus", null);
  return true;
}

/** A hidden terminal may still have the keyboard: it is due (K12, K13), now or once no overlay is open.
 *  @param {string | null} kind the object in front, null for Herdr's terminals */
export function giveBack(kind) {
  state = { ...state, due: true };
  tick(kind);
}

/** Something else came to the front: what was due before is not any more. */
function forget() {
  state = { ...state, due: false, over: null, large: null };
}

/** An object came to the front (K7); without `keyboard` something else takes it, such as its terminal
 *  (K8). @param {{ keyboard: boolean }} o */
export function objectShown({ keyboard }) {
  forget();
  state.next = !keyboard && overlayOpen() ? "nobody" : "object";
  closeTerminal();
  if (keyboard) giveObject();
  else share("bakers.keyboard", null);
}

/** Herdr's terminals came to the front; `pane` is the active tab's (K9). @param {string | null} pane */
export function terminalsShown(pane) {
  forget();
  closeTerminal();
  share("bakers.keyboard", null);
  if (pane) focusPane({ pane });
}

/** An overlay of the tree's own, such as its filter: closed by a key it gives the tree the keyboard,
 *  whatever is in front, unless something else was brought there meanwhile (K2).
 *  @param {string | null} id */
export function treeOverlay(id) {
  const { tab, panes } = standing();
  state = { ...state, over: { id, tab, panes }, large: null };
}

/** A view of the mod that can have the keyboard, for K18. @param {Taker} by @param {Holder} holder */
export function holdsKeyboard(by, holder) {
  holders.set(by, holder);
}

/** The view of the mod that has the keyboard. @returns {Taker | null} */
function holderNow() {
  for (const [by, holder] of holders)
    try {
      if (holder.has()) return by;
    } catch {
      holders.delete(by); // Herdr released its handle with its copy
    }
  return null;
}

/** An overlay of the mod is about to open: what has the keyboard may get it back (K18). One that comes
 *  from another overlay counts from before the first. One with a terminal gives way to it (K19). */
export function overlayOpens() {
  if (terminalOpen() && state.large) {
    pressedPast(/** @type {string} */ (state.large.id)); // no key closed it
    state = { ...state, large: { ...state.large, id: null } };
  }
  const first = !overlayOpen() && !closedUntold();
  closeTerminal();
  if (!first) return;
  const terminal = focusedBlock();
  before = holderNow() ?? (terminal ? { terminal } : null);
}

/** Whether what had the keyboard is on screen. @param {Give} to */
function shows(to) {
  if (to === null) return false;
  if (typeof to === "object") return onScreen(layout(), to.terminal);
  return holders.get(to)?.shown() ?? false;
}

/** An overlay with a terminal opened (K18). @param {string} id */
export function terminalOverlay(id) {
  const { tab, panes } = standing();
  terminalOpened(id);
  state = { ...state, large: { id, to: before, tab, panes } };
}

/** @param {Give} to */
function give(to) {
  if (to === null) return;
  if (typeof to === "object") focusPane(to);
  else if (to === "tree" || to === "object") giveObject();
  else ask(to);
}

/** A tick: what the rules K1 to K6 and K18 say.
 *  @param {string | null} kind the object in front, null for Herdr's terminals */
export function tick(kind) {
  const open = overlayOpen();
  const r = decide(state, {
    ...standing(),
    open,
    closed: open ? null : closedByKey(),
    detail: kind !== null,
    block: focusedBlock(),
    awaited: Boolean(shared("bakers.focus")),
    shown: shows(state.large?.to ?? null),
  });
  state = r.state;
  give(r.give);
}
