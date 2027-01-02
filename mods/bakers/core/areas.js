// core/areas: the one writer of live terminals into the layout's tree. A terminal is always a block
// of the layout, never part of a view, and Herdr takes only whole trees; two writers would bring
// back each other's old state. So a feature registers where its terminals stand ("layout.area")
// and what it wants there, and one window task writes them all:
//   label      what a failure is told about ("Run area")
//   stack      the stack that holds the terminals, one of them shown
//   parent     the node the column goes into (as its last child), or that holds the stack
//   column()   the column around the stack, for a stack the installed layout does not have
//   header     { id, shown() }: a block of the column that stands over the stack only when shown() says so
//   fixed      ids of the stack's own children, kept before the terminals; the first one shows when
//              Herdr refused the terminals (isRefused; an area without any hides itself then)
//   want()     { kids: { id, terminal }[], active, visible }: the terminals, the shown child and
//              whether the place is on screen; null leaves the area alone
// Nothing here starts, ends, moves or relabels a terminal.
import { layout, notify, run, shared } from "herdr";
import { asWanted, objectInFront, putBack } from "./front.js";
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
import {
  awaitTerminal,
  dropAwaited,
  focusedBlock,
  giveBack,
  terminalsOnScreen,
} from "./keyboard.js";
import { closeTerminals } from "./overlays.js";
import { all } from "./registry.js";
import { signal } from "./signal.js";

/** @typedef {{ id: string, terminal: string }} Kid */
/** @typedef {{ kids: Kid[], active: string, visible: boolean }} Want */
/** @typedef {{ id: string, label: string, stack: string, parent: string, column?: () => any, header?: { id: string, shown: () => boolean }, fixed?: string[], want: () => Want | null }} Area */

/** layout() may tell the state before a command for this long. */
const LAG_MS = 2000;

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

/** @param {Kid[]} kids */
const keyOf = (kids) => JSON.stringify(kids);

/** Whether Herdr refused these terminals and the area does not hold the first of them: what stands
 *  there may be another object's, so a view has to stand in its place.
 *  @param {string} id the area's @param {Kid[]} kids */
export function isRefused(id, kids) {
  if (failed.get(id) !== keyOf(kids)) return false;
  const [first] = kids;
  return !first || findNode(layout(), first.id)?.content?.terminal !== first.terminal;
}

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
  const others = base.children
    .filter((/** @type {any} */ c) => c.id !== area.stack && !want.kids.some((k) => k.id === c.id))
    .map((/** @type {any} */ c) => {
      if (c.id !== area.header?.id) return c;
      const { hidden: _hidden, ...header } = c;
      return area.header?.shown() ? header : { ...header, hidden: true };
    });
  const node = { ...rest, children: [...others, stack] };
  const inParent = findNode(root, area.parent)?.children?.includes(col);
  return withNode(inParent ? root : withoutNode(root, fresh.id), node, area.parent, null);
}

/** Tells why the terminals could not be written. When one of them was to get the keyboard, the detail
 *  takes it: a hidden terminal may still have it.
 *  @param {Area} area @param {Kid[]} kids @param {string} reason */
function refused(area, kids, reason) {
  failed.set(area.id, keyOf(kids));
  if (dropAwaited(kids.map((k) => k.terminal))) giveBack(objectInFront());
  notify({ title: `${area.label} not updated`, body: reason, level: "error" });
  signal(); // the view in its place says so
}

/** Writes the tree, then puts back what the user changed meanwhile and looks again: a wish may have
 *  changed too. @param {any} tree @param {{ area: Area, kids: Kid[] }[]} parts @param {number} now */
async function write(tree, parts, now) {
  const mine = { at: now };
  pending = mine;
  const reason = await setLayout(tree);
  if (pending !== mine) return; // given up, another write took over
  pending = null;
  if (reason === null)
    for (const { area, kids } of parts) written.set(area.id, { key: keyOf(kids), at: Date.now() });
  else if (parts.length > 1) single = true;
  else refused(parts[0].area, parts[0].kids, reason);
  putBack(now);
  const asked = lastShown();
  if (Number(shared("bakers.panelHiddenAt") ?? 0) >= now) hidePanel();
  else if (asked && asked.at >= now) showPanel(asked.child);
  syncAreas();
}

/** Switches the area's stack when another child is wanted; when the covered terminal had the keyboard,
 *  the next one gets it, or the detail. @param {any} root @param {Area} area
 *  @param {Want} want @param {number} now */
function select(root, area, want, now) {
  const stack = findNode(root, area.stack);
  if (!stack || stack.active === want.active) return;
  const what = `select ${area.id}`;
  if (lagging(what, want.active, now)) return;
  written.set(what, { key: want.active, at: now });
  const typed = focusedBlock();
  const next = want.kids.find((k) => k.id === want.active);
  if (typed && stack.children?.some((/** @type {any} */ c) => c.content?.terminal === typed)) {
    if (!next) giveBack(objectInFront());
    else if (next.terminal !== typed) awaitTerminal(next.terminal, now);
  }
  run("layout.select", { stack: area.stack, child: want.active });
}

/** Shows or hides the area's header. @param {any} root @param {Area} area @param {number} now */
function syncHeader(root, { id, header }, now) {
  const node = header && findNode(root, header.id);
  if (!header || !node) return;
  const shown = header.shown();
  const what = `header ${id}`;
  if (shown === !node.hidden || lagging(what, String(shown), now)) return;
  written.set(what, { key: String(shown), at: now });
  run(shown ? "layout.show" : "layout.hide", { id: header.id });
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
  /** @type {{ area: Area, kids: Kid[] }[]} */
  const parts = [];
  let next = /** @type {any} */ (root);
  for (const area of /** @type {Area[]} */ (all("layout.area"))) {
    const want = area.want();
    const key = want && keyOf(want.kids);
    // Also while it is not shown: a refused area is hidden until something else is wanted there.
    if (failed.get(area.id) !== key) failed.delete(area.id);
    if (!want?.visible || key === null) continue;
    if (holds(root, area, want)) {
      select(root, area, want, now);
      syncHeader(root, area, now);
      const kid = want.kids.find((k) => k.id === want.active);
      if (kid) shown.add(kid.terminal);
      continue;
    }
    if (area.fixed && isRefused(area.id, want.kids))
      select(root, area, { ...want, kids: [], active: area.fixed[0] }, now);
    if (!free || failed.has(area.id) || lagging(area.id, key, now)) continue;
    if (single && parts.length) continue;
    const tree = place(next, area, want);
    if (tree) {
      next = tree;
      parts.push({ area, kids: want.kids });
    } else refused(area, want.kids, `the layout has no ${area.parent} for it`);
  }
  terminalsOnScreen(shown, now);
  if (!parts.length) return;
  asWanted(next);
  asShown(next);
  void write(next, parts, now);
}

/** Gives a terminal of an area the keyboard as soon as it shows. @param {string} terminal */
export function focusTerminal(terminal) {
  closeTerminals();
  awaitTerminal(terminal, Date.now());
  failed.clear();
  syncAreas();
}
