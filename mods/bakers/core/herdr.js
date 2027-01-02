// core/herdr: reading Herdr's live data: where a terminal runs, the keys bound to our commands, the layout
// tree (find, put and remove a node) and writing it.
import { exec, home, keys, layout, run, setShared, shared } from "herdr";

/** The key bound to one of our commands, with its last letter upper case as the menus write it:
 *  cmd-shift-o reads cmd-shift-O; null without one. @param {string} command @returns {string | null} */
export function keysOf(command) {
  const bound = keys().find((b) => b.action === `bakers.${command}`)?.keys;
  return bound?.replace(/-([a-z])$/, (_m, c) => `-${c.toUpperCase()}`) ?? null;
}

/** Where an address is: the name before the slash, null for this computer.
 *  @param {any} address */
export function machineIn(address) {
  const i = String(address ?? "").indexOf("/");
  return i < 0 ? null : String(address).slice(0, i);
}

/** Where a terminal runs, in words. @param {any} terminal */
export function machineOf(terminal) {
  if (!terminal?.address) return null;
  return machineIn(terminal.address) ?? "this computer";
}

/** A node of Herdr's live layout tree (layout()) by id. @param {any} node @param {string} id @returns {any} */
export function findNode(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = findNode(child, id);
    if (found) return found;
  }
  return null;
}

/** Whether a terminal's block of the layout is on screen: nothing around it is hidden, and it stands in the
 *  shown child of each stack. @param {any} node @param {string} terminal @returns {boolean} */
export function onScreen(node, terminal) {
  if (!node || node.hidden) return false;
  if (node.content?.terminal === terminal) return true;
  const shown = (node.children ?? []).filter(
    (/** @type {any} */ c) => node.type !== "stack" || c.id === node.active,
  );
  return shown.some((/** @type {any} */ c) => onScreen(c, terminal));
}

/** A sidebar narrower than this shows no tree (Herdr's own button makes it 44 px). */
const NARROW = 120;

/** Whether the sidebar is too narrow for the tree. */
export const treeNarrow = () => (findNode(layout(), "sidebar")?.size?.px ?? NARROW) < NARROW;

/** Whether the sidebar shows the tree. */
export function treeShown() {
  const s = findNode(layout(), "sidebar");
  return Boolean(s && !s.hidden && !treeNarrow());
}

/** @param {any} node @param {string} id @returns {any} the node whose child has the id */
function parentOf(node, id) {
  for (const child of node?.children ?? []) {
    if (child.id === id) return node;
    const found = parentOf(child, id);
    if (found) return found;
  }
  return null;
}

/**
 * A copy of a layout tree with `node` in place of the node of its id, or, when there is none,
 * inserted into `parent`'s children right after the child `after` (null: as the last one); null when
 * it cannot go in.
 * @param {any} root @param {any} node @param {string} parent @param {string | null} after @returns {any}
 */
export function withNode(root, node, parent, after) {
  // Herdr's mod runtime has no structuredClone; a layout tree is plain JSON.
  const copy = JSON.parse(JSON.stringify(root));
  const add = JSON.parse(JSON.stringify(node));
  const at = parentOf(copy, node.id);
  if (at) {
    at.children[at.children.findIndex((/** @type {any} */ c) => c.id === node.id)] = add;
    return copy;
  }
  const p = findNode(copy, parent);
  if (after === null) {
    if (!p?.children) return null;
    p.children.push(add);
    return copy;
  }
  const i = (p?.children ?? []).findIndex((/** @type {any} */ c) => c.id === after);
  if (i < 0) return null;
  p.children.splice(i + 1, 0, add);
  return copy;
}

/** A copy of a layout tree without the node of this id; an equal copy when there is none.
 * @param {any} root @param {string} id @returns {any} */
export function withoutNode(root, id) {
  // Herdr's mod runtime has no structuredClone; a layout tree is plain JSON.
  const copy = JSON.parse(JSON.stringify(root));
  const at = parentOf(copy, id);
  if (at) at.children = at.children.filter((/** @type {any} */ c) => c.id !== id);
  return copy;
}

/** Asks the open window to take the tree. Rejects when the command cannot start or is stopped.
 *  @param {string} command @param {any} tree @returns {Promise<string | null>} */
async function layoutSet(command, tree) {
  const args = ["do", "layout.set", JSON.stringify({ layout: tree })];
  const r = await exec(command, args, { timeout: 3000 });
  if (r.code === 0) return null;
  let error;
  try {
    error = JSON.parse(r.stdout)?.error;
  } catch {
    // no answer from the window: stderr says why
  }
  return String(error || r.stderr.trim() || `herdr-app exited with ${r.code}`);
}

/** @type {number | null} when the newest tree under way was sent */
let writing = null;
/** An answer later than this never comes: the copy that asked closed. setLayout answers within 3 s. */
export const GIVE_UP = 3500;

/** Whether a layout tree is being written: until Herdr answers, layout() tells the one before.
 *  @param {number} now */
export const writingTree = (now) => writing !== null && now - writing < GIVE_UP;

/**
 * Replaces the shown layout's tree, through the `herdr-app` command: run("layout.set") refuses a
 * tree nested deeper than 16 levels, which Herdr's own layout with a run in the panel is, and
 * tells the mod nothing about any other refusal. Resolves to null, or to the reason it failed.
 * @param {any} tree @returns {Promise<string | null>}
 */
export async function setLayout(tree) {
  const mine = Date.now();
  writing = mine;
  try {
    return await sendTree(tree);
  } finally {
    if (writing === mine) writing = null;
  }
}

/** @param {any} tree @returns {Promise<string | null>} */
async function sendTree(tree) {
  const reason = (/** @type {any} */ e) => String(e?.message ?? e);
  try {
    return await layoutSet("herdr-app", tree);
  } catch (e) {
    if (/took longer than/.test(reason(e))) return reason(e);
    // Not on the PATH of an app started from a launcher: Herdr's installers put it here.
    try {
      return await layoutSet(`${home()}/.local/bin/herdr-app`, tree);
    } catch (again) {
      return /took longer than/.test(reason(again)) ? reason(again) : reason(e);
    }
  }
}

/** Shows the right panel on one of its children, and remembers which one was asked for last.
 *  @param {string} child */
export function showPanel(child) {
  setShared("bakers.panelHiddenAt", null);
  setShared("bakers.panelShown", { child, at: Date.now() });
  run("layout.select", { stack: "panel-body", child });
  run("layout.show", { id: "panel" });
}

/** The panel child asked for last and when, from any copy of the mod; null before the first.
 *  @returns {{ child: string, at: number } | null} */
export function lastShown() {
  return /** @type {any} */ (shared("bakers.panelShown")) ?? null;
}

/** Hides the right panel. The time is kept for a layout tree copied before it was hidden, which
 *  would show the panel again. */
export function hidePanel() {
  setShared("bakers.panelHiddenAt", Date.now());
  run("layout.hide", { id: "panel" });
}

/** For this long after showPanel or hidePanel layout() may still tell the panel from before. */
const PANEL_LAG_MS = 2000;

/** Puts the panel as last asked for into a tree copied from layout(). @param {any} tree changed in
 *  place */
export function asShown(tree) {
  const panel = findNode(tree, "panel");
  const body = findNode(panel, "panel-body");
  if (!panel || !body) return;
  const now = Date.now();
  if (now - Number(shared("bakers.panelHiddenAt") ?? 0) < PANEL_LAG_MS) panel.hidden = true;
  const asked = lastShown();
  if (!asked || now - asked.at >= PANEL_LAG_MS) return;
  body.active = asked.child;
  if (!shared("bakers.panelHiddenAt")) panel.hidden = false;
}
