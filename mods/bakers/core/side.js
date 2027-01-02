// core/side: the panel beside an open object: its tabs, which modules add ("side.tab"), which of them
// is chosen, and whether the side is shown. A tab is
//   of        the kind of object ("front.object") it belongs to; order sorts them
//   label(id) its words; count(id) how many it lists; shown(id) whether there is one now (absent: always)
//   route     the view drawn below the tabs
//   child(id) the panel's child that shows it: "side" (that view, the default) or another block
// A kind registers as "front.object": { id() the selected one or null, label(id), width, open(id),
// select(id) (these two: core/opened.js), head(id) what the header shows, actions(id) the items of its
// Actions menu, keys(id, key, cx) its keys where no view of its own takes them }. With Herdr's tabs in front the panel is Herdr's again
// (Files, Changes).
import { layout, shared } from "herdr";
import { front, isDetail, showDetail } from "./front.js";
import { findNode, hidePanel, showPanel } from "./herdr.js";
import { focusedBlock, giveObject } from "./keyboard.js";
import { all, get } from "./registry.js";
import { share } from "./signal.js";

/** A row of a list beside an open object: its facts, its title, a dot for its run, why it cannot be opened,
 *  what a click performs and its buttons (off without an action).
 *  @typedef {{ state: "blocked" | "waiting" | "unknown" | "working" | "starting" | "idle", title: string }} RowDot
 *  @typedef {{ id: string, meta: (string | null)[], title: string, name?: string, dot?: RowDot | null,
 *   reason?: string | null, open?: any[] | null,
 *   tools?: { id: string, label: string, action: any[] | null, hover?: boolean }[] }} Row */
/** Rows under a heading that opens and closes them. count: how many there are; rows: those to draw, which may
 *  be some below a closed heading too; toggle: the action of a click on the heading.
 *  @typedef {{ id: string, label: string, count: number, open: boolean, toggle: any[], rows: Row[] }} Group */
/** @typedef {{ id: string, of: string, label: (id: string) => string, count?: (id: string) => number, route: string, shown?: (id: string) => boolean, child?: (id: string) => string }} Tab */
/**
 * An object as the header over the middle and the panel shows it; a part that is absent or empty is not drawn. stateAction: what a click on the state does, null while nothing can.
 * @typedef {{ parent?: { label: string, action: any[] }, name?: string,
 *   dot?: RowDot | null, title: string,
 *   state?: string | null, stateAction?: any[] | null,
 *   facts: { label: string, value: string, mono?: boolean, cut?: boolean }[],
 *   links: { label: string, url: string }[] }} Head
 */

const VIEW = "side";
/** @type {string | null} what the panel was last switched to: done once, so Herdr's own commands on
 *  the panel are not fought */
let applied = null;

export function _resetForTests() {
  applied = null;
}

/** The tabs of an open object. @param {string} kind @param {string} id @returns {Tab[]} */
export const sideTabs = (kind, id) =>
  all("side.tab").filter((t) => t.of === kind && (t.shown?.(id) ?? true));

const chosen = () => /** @type {Record<string, string>} */ (shared("bakers.sideTab") ?? {});

/** The tab shown for an object: the one chosen for its kind, else the first. @param {string} kind
 *  @param {string} id @returns {Tab | null} */
export function chosenTab(kind, id) {
  const tabs = sideTabs(kind, id);
  return tabs.find((t) => t.id === chosen()[kind]) ?? tabs[0] ?? null;
}

/** @param {string} kind @param {string} tab */
export function chooseTab(kind, tab) {
  share("bakers.sideTab", { ...chosen(), [kind]: tab });
}

/** @param {string | null | undefined} kind */
function objectOf(kind) {
  const def = kind ? get("front.object", kind) : null;
  const id = def?.id() ?? null;
  return def && id !== null ? { kind: String(kind), id: String(id), label: def.label(id) } : null;
}

/** The open object: the one in front, else the last one that was; null before any was opened.
 *  @returns {{ kind: string, id: string, label: string } | null} */
export function openObject() {
  const last = /** @type {string | undefined} */ (shared("bakers.detail"));
  const kinds = [isDetail() ? front() : last, ...all("front.object").map((d) => d.id)];
  for (const kind of kinds) {
    const o = objectOf(kind);
    if (o) return o;
  }
  return null;
}

/** What the header shows of the open object; null without one. @returns {Head | null} */
export function headOf() {
  const o = openObject();
  return o ? (get("front.object", o.kind).head?.(o.id) ?? null) : null;
}

/** The items of the open object's Actions menu.
 *  @returns {import("./actions.js").MenuItem[]} */
export function menuOf() {
  const o = openObject();
  return o ? (get("front.object", o.kind).actions?.(o.id) ?? []) : [];
}

/** The panel's child wanted for what is in front; null with Herdr's tabs in front, for a kind without
 *  tabs, and while the user keeps the side hidden. */
function wanted() {
  if (!isDetail() || shared("bakers.sideHidden")) return null;
  const o = objectOf(front());
  const tab = o && chosenTab(o.kind, o.id);
  return o && tab ? (tab.child?.(o.id) ?? VIEW) : null;
}

/** Whether the panel shows this child, or is about to: layout() may tell it later.
 *  @param {string} child */
export const sideShows = (child) => wanted() === child;

/** Whether the view of a tab beside an open object is on screen. @param {string} kind @param {string} tab */
export function tabShows(kind, tab) {
  const o = front() === kind && sideShows(VIEW) ? objectOf(kind) : null;
  return o !== null && chosenTab(kind, o.id)?.id === tab;
}

/** Whether a terminal block stands below a node. @param {any} node @param {string} terminal
 *  @returns {boolean} */
const holds = (node, terminal) =>
  node?.content?.terminal === terminal ||
  (node?.children ?? []).some((/** @type {any} */ c) => holds(c, terminal));

/** Has the keyboard taken from a terminal of a stack that its next child hides: Herdr would leave it
 *  there. @param {any} body the stack @param {string | null} child */
export function leaveTerminal(body, child) {
  const terminal = focusedBlock();
  if (!terminal || !holds(body, terminal)) return;
  if (!child || !holds(findNode(body, child), terminal)) giveObject();
}

/** A tick: the panel follows the detail in front, its chosen tab and whether the side is hidden. */
export function syncSide() {
  if (!isDetail()) {
    applied = null;
    return;
  }
  const child = wanted();
  const key = child ? `${front()}|${child}` : "hidden";
  if (applied === key) return;
  applied = key;
  leaveTerminal(findNode(layout(), "panel-body"), child);
  if (child) showPanel(child);
  else hidePanel();
}

/** The next tab of an object, round and round; a hidden side shows again. @param {string} kind
 *  @param {string} id */
export function nextSideTab(kind, id) {
  const tabs = sideTabs(kind, id);
  const at = tabs.findIndex((t) => t.id === chosenTab(kind, id)?.id);
  if (tabs.length) showSide(kind, tabs[(at + 1) % tabs.length].id);
}

/** @param {boolean} hidden */
function setHidden(hidden) {
  share("bakers.sideHidden", hidden);
  applied = null;
  syncSide();
}

/** The detail to the front; when it is there, its side off and on. */
export function toggleSide() {
  if (isDetail()) return setHidden(!findNode(layout(), "panel")?.hidden && wanted() !== null);
  const o = openObject();
  if (o) showDetail(o.kind);
}

/** Shows a tab of a kind, the side with it. @param {string} kind @param {string} tab */
export function showSide(kind, tab) {
  chooseTab(kind, tab);
  setHidden(false);
}
