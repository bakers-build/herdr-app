// core/areas: the one writer of live terminals into the layout's tree. A terminal is always a block
// of the layout, never part of a view, and Herdr takes only whole trees; two writers would bring
// back each other's old state. So a feature registers where its terminals stand ("layout.area")
// and what it wants there, and one window task writes them all:
//   label      what a failure is told about ("Run area")
//   stack      the stack that holds the terminals, one of them shown
//   parent     the node the column goes into (as its last child), or that holds the stack
//   column()   the column around the stack, for a stack the installed layout does not have
//   fixed      ids of the stack's own children, kept before the terminals
//   want()     { kids: { id, terminal }[], active, visible }: the terminals, the shown child and
//              whether the place is on screen; null leaves the area alone
// Nothing here starts, ends, moves or relabels a terminal.
import { layout, notify, run, setShared, shared } from "herdr";
import { asWanted, focusedBlock, putBack } from "./front.js";
import {
  asShown,
  findNode,
  GIVE_UP,
  hidePanel,
  lastShown,
  setLayout,
  showPanel,
  withNode,
  withoutNode,
} from "./herdr.js";
import { all } from "./registry.js";

/** @typedef {{ id: string, terminal: string }} Kid */
/** @typedef {{ kids: Kid[], active: string, visible: boolean }} Want */
/** @typedef {{ id: string, label: string, stack: string, parent: string, column?: () => any, fixed?: string[], want: () => Want | null }} Area */

/** layout() may tell the state before a command for this long. */
const LAG_MS = 2000;
/** A terminal not shown within this time does not get the keyboard any more. */
const FOCUS_MS = 5000;

/** @type {Map<string, { key: string, at: number }>} what was written last, by area and by select */
const written = new Map();
/** @type {Map<string, string>} the wish (keyOf) that could not be written, by area: not tried again
 *  until another one, or until a terminal's focus is asked for */
const failed = new Map();
/** @type {{ at: number } | null} the write under way */
let pending = null;
/** Whether the areas are written one by one: a tree with several was refused. */
let single = false;

export function _resetForTests() {
  written.clear();
  failed.clear();
  pending = null;
  single = false;
}

/** @param {Want} want */
const keyOf = (want) => JSON.stringify(want.kids);

/** @param {string} what @param {string} key @param {number} now */
const lagging = (what, key, now) => {
  const w = written.get(what);
  return w !== undefined && w.key === key && now - w.at < LAG_MS;
};

/** Whether the area stands in the tree with exactly these terminals. @param {any} root
 *  @param {Area} area @param {Want} want */
function holds(root, area, want) {
  const own = area.column?.().id;
  if (own) {
    const there = findNode(root, area.parent)?.children ?? [];
    if (!there.some((/** @type {any} */ c) => c.id === own)) return false;
  }
  const stack = findNode(root, area.stack);
  const fixed = area.fixed ?? [];
  const have = stack?.type === "stack" ? (stack.children ?? []) : [];
  return (
    have.length === fixed.length + want.kids.length &&
    fixed.every((id, i) => have[i].id === id) &&
    want.kids.every((k, i) => {
      const h = have[fixed.length + i];
      return h.id === k.id && h.content?.terminal === k.terminal;
    })
  );
}

/** The area's stack with these terminals; what the layout has of it is kept, sizes included.
 *  @param {any} old @param {Area} area @param {Want} want */
function stackOf(old, area, want) {
  const had = (/** @type {string} */ id) =>
    (old?.children ?? []).find((/** @type {any} */ c) => c.id === id);
  return {
    ...(old?.type === "stack" ? old : { id: area.stack, type: "stack", size: { weight: 1 } }),
    active: want.active,
    children: [
      ...(area.fixed ?? []).flatMap((id) => had(id) ?? []),
      ...want.kids.map((k) => ({
        ...(had(k.id) ?? { id: k.id, type: "block" }),
        content: { terminal: k.terminal },
      })),
    ],
  };
}

/** A copy of the tree with the area's terminals; null without a place for them. @param {any} root
 *  @param {Area} area @param {Want} want */
function place(root, area, want) {
  const old = findNode(root, area.stack);
  const stack = stackOf(old, area, want);
  if (!area.column) return old ? withNode(root, stack, area.parent, null) : null;
  const fresh = area.column();
  const col = findNode(root, fresh.id);
  const base = col?.type === "column" ? col : fresh;
  const { hidden: _hidden, ...rest } = base;
  const others = base.children.filter(
    (/** @type {any} */ c) => c.id !== area.stack && !want.kids.some((k) => k.id === c.id),
  );
  const node = { ...rest, children: [...others, stack] };
  const inParent = findNode(root, area.parent)?.children?.includes(col);
  return withNode(inParent ? root : withoutNode(root, fresh.id), node, area.parent, null);
}

/** @param {Area} area @param {string} key @param {string} reason */
function refused(area, key, reason) {
  failed.set(area.id, key);
  setShared("bakers.focus", null);
  notify({ title: `${area.label} not updated`, body: reason, level: "error" });
}

/** Writes the tree, then puts back what the user changed meanwhile and looks again: a wish may have
 *  changed too. @param {any} tree @param {{ area: Area, key: string }[]} parts @param {number} now */
async function write(tree, parts, now) {
  const mine = { at: now };
  pending = mine;
  const reason = await setLayout(tree);
  if (pending !== mine) return; // given up, another write took over
  pending = null;
  if (reason === null)
    for (const { area, key } of parts) written.set(area.id, { key, at: Date.now() });
  else if (parts.length > 1) single = true;
  else refused(parts[0].area, parts[0].key, reason);
  putBack(now);
  const asked = lastShown();
  if (Number(shared("bakers.panelHiddenAt") ?? 0) >= now) hidePanel();
  else if (asked && asked.at >= now) showPanel(asked.child);
  syncAreas();
}

/** Gives the asked terminal the keyboard once its block shows: Herdr finds only a visible one.
 *  @param {Set<string>} shown the terminals on screen @param {number} now */
function settleFocus(shown, now) {
  const ask = /** @type {{ terminal: string, at: number } | null} */ (shared("bakers.focus"));
  if (!ask) return;
  const late = now - ask.at > FOCUS_MS;
  if (!late && !shown.has(ask.terminal)) return;
  if (!late) run("pane.focus", { terminal: ask.terminal });
  setShared("bakers.focus", null);
}

/** Switches the area's stack when another child is wanted; the keyboard goes along when the covered
 *  terminal had it. @param {any} root @param {Area} area
 *  @param {Want} want @param {number} now */
function select(root, area, want, now) {
  if (findNode(root, area.stack)?.active === want.active) return;
  const what = `select ${area.id}`;
  if (lagging(what, want.active, now)) return;
  written.set(what, { key: want.active, at: now });
  const typed = focusedBlock();
  const next = want.kids.find((k) => k.id === want.active);
  if (next && next.terminal !== typed && want.kids.some((k) => k.terminal === typed))
    setShared("bakers.focus", { terminal: next.terminal, at: now });
  run("layout.select", { stack: area.stack, child: want.active });
}

/**
 * The window task's tick: every area on screen shows the terminals it wants. The tree is written
 * only when an area's terminals changed (it rewrites the layout file), all in one write and one
 * write at a time; another shown child is only a layout.select.
 * @param {number} [now]
 */
export function syncAreas(now = Date.now()) {
  const root = layout();
  const free = pending === null || now - pending.at >= GIVE_UP;
  /** @type {Set<string>} */
  const shown = new Set();
  /** @type {{ area: Area, key: string }[]} */
  const parts = [];
  let next = /** @type {any} */ (root);
  for (const area of /** @type {Area[]} */ (all("layout.area"))) {
    const want = area.want();
    if (!want?.visible) continue;
    const key = keyOf(want);
    if (failed.get(area.id) !== key) failed.delete(area.id);
    if (holds(root, area, want)) {
      select(root, area, want, now);
      const kid = want.kids.find((k) => k.id === want.active);
      if (kid) shown.add(kid.terminal);
      continue;
    }
    if (!free || failed.has(area.id) || lagging(area.id, key, now)) continue;
    if (single && parts.length) continue;
    const tree = place(next, area, want);
    if (tree) {
      next = tree;
      parts.push({ area, key });
    } else refused(area, key, `the layout has no ${area.parent} for it`);
  }
  settleFocus(shown, now);
  if (!parts.length) return;
  asWanted(next);
  asShown(next);
  void write(next, parts, now);
}

/** Gives a terminal of an area the keyboard as soon as it shows. @param {string} terminal */
export function focusTerminal(terminal) {
  setShared("bakers.focus", { terminal, at: Date.now() });
  failed.clear();
  syncAreas();
}
