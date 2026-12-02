// Resources: the docs, artifacts, PRs, commands and links the shown agent pointed you to in its replies (the
// helper's `resources` command, docs/protocol.md "res"). A window under the bar's right edge (⌘⇧R or
// the bar's button); the button's badge counts the ones newer than you last saw.
//
// The lists themselves are in memory (`cache`, module code is shared by every copy): the last CACHE_MAX agents,
// { terminal, cursor, items, at, error? } each, so going back to an agent shows its list at once and asks only
// --since its cursor. Not persisted: after a restart the first ask is a full read (owner 11-25: 761 items made a
// 179 KB value written each change).
// Kept in shared() (persisted), so every copy of the mod and a restart see the same:
//   bakery.res.data        { terminal, cursor, count, at, error?, v }: what changed last, small; `v` goes up at
//                             each change, so the other copies draw again. `error`: "old" or "missing", the helper on
//                             the agent's machine cannot list them
//   bakery.res.collapsed   the ids of the folded groups (GROUPS), for every agent
//   bakery.res.on          the helper has the command (older helpers: no button)
//   bakery.res.open        the open window's overlay id; bakery.res.run: the app run it was opened in (RUN).
//                             An id from another run (before a restart) is not open: no heartbeat, nothing written while open
//   bakery.res.frame       where it was opened (placement()); the chat does not move for it
//   bakery.res.scope       "agent" (P1 has only "This agent")
//   bakery.res.seen.<t>    the newest last_ts seen in the open window; set to the newest one the first
//                             time an agent is seen, so an old conversation does not light the badge
//   bakery.res.removed.<t> [{ id, last_ts }] taken off the list; one mentioned again later
//                             (a newer last_ts) comes back. A bare id string is also read (removed for good).
//   bakery.res.jump        { terminal, row, at }: the chat scrolls to that row once
import { shared, setShared, closeOverlay, exec, window } from "herdr";
import {
  currentAgent,
  machineOf,
  showScreen,
  sidebarShown,
  KEY_WIN_W,
  KEY_SIDE_W,
} from "../shell/state.js";
import { chatOn } from "../shell/store.js";
import { hasCommand } from "../core/helper.js";
import { openRoute } from "../core/router.js";
import { GUTTER, columnWidth } from "../core/markdown/measure.js";
import * as repository from "./repository.js";
import {
  applyAnswer,
  sameItems,
  newest,
  removedOf,
  visible,
  badgeCount,
  layoutGroups,
} from "./presenter/groups.js";

/** @typedef {import("./presenter/groups.js").Item} Item */
/** @typedef {import("./presenter/groups.js").ResData} ResData */
/** Where the window goes (placement()).
 *  @typedef {{ at: { x: number, y: number }, width: number, height: number, drawer: boolean, right: number }} Frame */
/** Why the last click did not open, or that it copied.
 *  @typedef {{ id: string, text: string, ok?: boolean }} Note */
/** What a click does (openPlan()).
 *  @typedef {{ why?: string, copy?: string, url?: string, cmd?: string, args?: string[] }} Plan */

export const KEY_DATA = "bakery.res.data";
export const KEY_ON = "bakery.res.on";
export const KEY_OPEN = "bakery.res.open";
export const KEY_RUN = "bakery.res.run";
export const KEY_SCOPE = "bakery.res.scope";
export const KEY_JUMP = "bakery.res.jump";
export const KEY_COLLAPSED = "bakery.res.collapsed";
/** @param {string} t */
export const seenKey = (t) => `bakery.res.seen.${t}`;
/** @param {string} t */
export const removedKey = (t) => `bakery.res.removed.${t}`;
/** @param {string | null | undefined} address */
export const term = (address) => String(address ?? "").replace(/^hc:/, "");

export const RES_MS = 5000; // one ask at most this often, over every copy
export const CACHE_MAX = 8; // agents whose list is kept in memory
export const PANEL_W = 320;
export const READ_GAP = 24; // at least this between the window and the chat's column and input
export const NARROW_W = 720; // below it: a drawer down the right side
const GAP = 12,
  TOP = 60; // under the 56 px bar
export const INPUT_GUESS = 160; // the chat input's height before chat.js has measured it (one line, status row: about 150)
const MIN_PANEL = 260; // less room right of the column: PANEL_W wide over the chat
export const KEY_INPUT_H = "bakery.input.height"; // the chat input's height (chat.js), for the window's bottom
const INPUT_W = 800,
  INPUT_SIDE = 16; // the chat input: max_w(800) inside px(16) (composer.js)
const REFIT_PX = 8; // a smaller change in height does not reopen the window
export const KEY_FRAME = "bakery.res.frame";
// This run of the app: module code runs once per app start and is shared by every copy (herdr AGENTS.md), so a
// window opened in this run carries it; after a restart the id left in shared has another one.
export const RUN = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
export const OPENS = ["md", "html", "htm", "pdf", "png", "svg"];

// Folds the group, or unfolds it (for every agent; kept over a restart).
/** @param {string} id */
export function toggleGroup(id) {
  const now = /** @type {string[]} */ (
    Array.isArray(shared(KEY_COLLAPSED)) ? shared(KEY_COLLAPSED) : []
  );
  setShared(KEY_COLLAPSED, now.includes(id) ? now.filter((x) => x !== id) : [...now, id]);
}

// What a click does: { copy } for a command (copied, never run); { url } for http(s); { cmd, args } for a file this computer may open (a doc of the
// kinds above, listed as there, an absolute path, an agent on this computer; openItem asks the helper
// again); else { why }.
/** @param {Item | null | undefined} item @param {string | null | undefined} address @param {string} [platform] @returns {Plan} */
export function openPlan(item, address, platform = window()?.platform) {
  if (!item) return { why: "Nothing to open." };
  // A command is copied, never run.
  if (item.kind === "cmd")
    return typeof item.target === "string" && item.target
      ? { copy: item.target }
      : { why: "Nothing to copy." };
  if (item.kind !== "doc") {
    return /^https?:\/\//i.test(item.target ?? "")
      ? { url: item.target }
      : { why: "Only web addresses open from here." };
  }
  const path = String(item.target ?? "");
  const m = machineOf(address);
  if (m) return { why: `This file is on ${m}. Open it there.` };
  if (!path.startsWith("/")) return { why: "Not a full path." };
  const file = /** @type {string} */ (path.split("/").pop());
  const ext = (file.split(".").pop() ?? "").toLowerCase();
  if (!OPENS.includes(ext)) return { why: "Bakery does not open this kind of file." };
  if (item.exists !== true) return { why: "File not found." };
  return { cmd: platform === "macos" ? "open" : "xdg-open", args: [path] };
}

// Opens it. A file: the helper looks at it now (`open-check`: links followed, the real file must be a kind
// above) and the real file opens; `exists` in the list may be old. `run`: how a file opens (tests pass their
// own). Resolves the plan that ran, or { why }.
/** @param {Item | null | undefined} item @param {string | null | undefined} address @param {import("gpui-kit").Context | null | undefined} cx @param {(cmd: string, args: string[]) => unknown} [run] @returns {Promise<Plan>} */
export async function openItem(item, address, cx, run = exec) {
  const p = openPlan(item, address);
  if (p.url) {
    cx?.open_url?.(p.url);
    return p;
  }
  if (p.copy) {
    cx?.write_to_clipboard?.(p.copy);
    return p;
  }
  if (!p.cmd) return p;
  if (!(await hasCommand("open-check")))
    return { why: "Update the Flockbook helper to open files." };
  const a = await repository.openCheck(/** @type {string[]} */ (p.args)[0]);
  const o = a.lines?.find((l) => l.type === "openable");
  if (a.error || !o) return { why: a.error?.message ?? "Could not look at the file." };
  if (o.ok !== true || typeof o.path !== "string" || !o.path.startsWith("/"))
    return { why: o.why || "Bakery does not open this file." };
  const plan = { cmd: p.cmd, args: [o.path] };
  run(plan.cmd, plan.args);
  return plan;
}

/** @param {Item} item @param {string} terminal */
export function removeItem(item, terminal) {
  const list = removedOf(shared(removedKey(terminal))).filter((r) => r.id !== item.id);
  list.push({ id: item.id, last_ts: item.last_ts ?? null });
  setShared(removedKey(terminal), list);
}

/** @param {Item} item @param {string} terminal */
export function jumpTo(item, terminal) {
  setShared(KEY_JUMP, { terminal, row: item.row, at: Date.now() });
  showScreen("chat");
}

// The lists in memory, by terminal, oldest first (a Map keeps the order things were put in).
/** @type {Map<string, ResData>} */
const cache = new Map();
/** @param {ResData} d */
function remember(d) {
  cache.delete(d.terminal);
  cache.set(d.terminal, d);
  while (cache.size > CACHE_MAX) cache.delete(/** @type {string} */ (cache.keys().next().value));
}
/** @param {ResData} d */
// Keeps `d` for its agent and says so in shared (small: no items), so every copy draws again.
export function putData(d) {
  remember(d);
  const prevData = /** @type {{ v?: number } | undefined} */ (shared(KEY_DATA));
  /** @type {{ terminal: string, cursor: any, count: number, at: number, v: number, error?: string }} */
  const s = {
    terminal: d.terminal,
    cursor: d.cursor ?? null,
    count: d.items?.length ?? 0,
    at: d.at,
    v: (prevData?.v ?? 0) + 1,
  };
  if (d.error) s.error = d.error;
  setShared(KEY_DATA, s);
}

// The list of this agent, when it is in memory.
/** @param {string | null | undefined} address */
export function dataFor(address) {
  return address ? (cache.get(term(address)) ?? null) : null;
}

// The bar's badge for the shown agent.
/** @param {string | null | undefined} address */
export function badgeFor(address) {
  const d = dataFor(address);
  if (!d) return 0;
  const t = term(address);
  return badgeCount(
    d.items,
    /** @type {number | null | undefined} */ (shared(seenKey(t))),
    shared(removedKey(t)),
  );
}

// One `resources` for the shown agent, at most each RES_MS over every copy (`force`: now). Redraws
// only when something changed.
// `busy`: when the ask now running started (0: none); `busyAt`: when it last heard back (a load in parts asks again
// and again in one ask). The task that asks can be dropped while it waits (the window that spawned it closed to fit),
// and then its `finally` never runs: an ask not heard from for BUSY_MS no longer counts.
// An ask that comes back after a newer one started drops its answer: it would write older data over the newer.
export const BUSY_MS = 15000;
// While a part of a load is read (a remote one can take longer): a poll waits this long before it asks again, so two
// asks never read the same part at once.
export const PART_MS = 60000;
// The bytes of a long log the helper reads at a time the first time, newest first (owner 11-27: the newest items show
// at once, "Loading earlier… N%" while older parts come). The same in the Mac app.
export const CHUNK = 8 * 1024 * 1024;
// `wantFull`: a full read was asked while another ask ran; it runs when that one ends (the window opened during
// the bar's delta: docs are looked at again all the same).
let busy = 0,
  busyAt = 0,
  busyMs = BUSY_MS,
  last = 0,
  lastT = /** @type {string | null} */ (null),
  wantFull = false;
export const forgetResources = () => {
  busy = 0;
  busyAt = 0;
  busyMs = BUSY_MS;
  last = 0;
  lastT = null;
  wantFull = false;
};
// The lists in memory gone, as after a restart (tests).
export const forgetCache = () => cache.clear();
// `full`: no cursor, so docs are looked at again (a file written after it was mentioned, a new title). A load in
// parts not done goes on from its cursor instead (its answers are all of the list so far, docs looked at again).
/** @param {import("gpui-kit").Context | null | undefined} cx @param {boolean} [force] @param {boolean} [full] */
export async function pollResources(cx, force = false, full = false) {
  if (!chatOn()) return; // Resources is part of the experimental chat view: no helper call, no transcript read
  const address = currentAgent()?.address ?? null;
  if (!address) return;
  if (busy && Date.now() - busyAt < busyMs) {
    if (full) wantFull = true;
    return;
  }
  if (full) wantFull = false;
  const t = term(address);
  // The cursor only with the list it belongs to: after a restart, a full read.
  let was = cache.get(t) ?? null;
  if (!force && was && lastT === t && Date.now() - last < RES_MS) return;
  const mine = Date.now();
  busy = mine;
  busyAt = mine;
  busyMs = BUSY_MS;
  last = mine;
  lastT = t;
  try {
    const on = await hasCommand("resources");
    if (busy !== mine) return;
    if (shared(KEY_ON) !== on) {
      setShared(KEY_ON, on);
      cx?.notify?.();
    }
    if (!on) return;
    let since = was && (!full || was.loading) ? was.cursor : null;
    for (;;) {
      // A part of a load: PART_MS (a first read keeps BUSY_MS, so a dropped one does not hold the next asks long). Asked
      // twice, a part is read twice: harmless, at worst the load starts again.
      busyMs = since && was?.loading ? PART_MS : BUSY_MS;
      const r = await repository.resources(address, since, CHUNK);
      if (busy !== mine) return;
      const next = applyAnswer(since ? was : null, t, r);
      if (!next) return;
      // Seen: the newest there the first time; not from a first part with nothing in it (an older part's items would
      // be "new").
      if (
        !next.error &&
        (next.items.length || !next.loading) &&
        (shared(seenKey(t)) === undefined || shared(seenKey(t)) === null)
      )
        setShared(seenKey(t), newest(next.items));
      // Drawn again only when the list, the hint or how far a load is changed: a new cursor alone is kept quietly.
      if (
        !was ||
        (was.error ?? null) !== (next.error ?? null) ||
        was.loading?.read !== next.loading?.read ||
        !sameItems(was.items, next.items)
      ) {
        putData(next);
        cx?.notify?.();
      } else if (next !== was) remember(next);
      else remember(was);
      // The next part at once, while this agent is shown (another one: it goes on when this one is shown again).
      if (!next.loading || next === was || term(currentAgent()?.address) !== t) return;
      // No further than the last part (the helper could not keep its state): not again and again; a later poll tries.
      if (was?.loading && next.cursor === was.cursor && next.loading.read <= was.loading.read)
        return;
      was = next;
      since = next.cursor;
      busyAt = Date.now();
      last = busyAt;
    }
  } finally {
    if (busy === mine) busy = 0;
    // Also after an early return above. An ask a newer one replaced leaves it to that one.
    if (wantFull && !busy) {
      wantFull = false;
      await pollResources(cx, true, true);
    }
  }
}

// Where the window goes: right of the chat's reading column, or a drawer down the right side of a narrow window.
// The chat never moves for it (owner 11-25): the window takes the room right of the column less READ_GAP and
// GAP, MIN_PANEL to PANEL_W wide; with less room it is PANEL_W wide over the chat. `paneW`: the chat's width (the
// window less the sidebar). `inputH`: the chat input's height (0: not measured yet, INPUT_GUESS); the window, a drawer
// too, ends GAP above it.
/** @param {number} winW @param {number} winH @param {number} [_count] @param {number} [_groups] @param {number} [paneW] @param {number} [inputH] @returns {Frame} */
export function placement(winW, winH, _count = 0, _groups = 0, paneW = winW, inputH = 0) {
  const h = winH > 0 ? winH : 800;
  const w = winW > 0 ? winW : 1200;
  const pane = paneW > 0 ? Math.min(paneW, w) : w;
  const bottom = h - (inputH > 0 ? inputH : INPUT_GUESS) - GAP;
  if (w < NARROW_W)
    return {
      at: { x: Math.max(0, w - PANEL_W), y: 0 },
      width: PANEL_W,
      height: Math.max(80, bottom),
      drawer: true,
      right: 0,
    };
  const r = readingLayout(pane, null);
  const room = w - (w - pane + r.left + r.width) - READ_GAP - GAP;
  const width = room >= MIN_PANEL ? Math.min(PANEL_W, room) : PANEL_W;
  // One height for any list (owner 11-25): from under the bar to GAP above the input. `_count`, `_groups`: not used.
  const height = Math.max(80, bottom - TOP);
  return {
    at: { x: Math.max(0, w - GAP - width), y: TOP },
    width,
    height,
    drawer: false,
    right: width + GAP,
  };
}

// The open window's frame, else null.
export const openFrame = () => (panelOpen() ? (shared(KEY_FRAME) ?? null) : null);

// The chat's reading column: `left` and `width` of the column, `inset` (always 0: the chat no longer makes room for
// the window), `composerRight` where the input ends (pane px). The same with the window open or closed.
/** @param {number} paneW @param {unknown} [_frame] */
export function readingLayout(paneW, _frame = null) {
  const w = paneW || 800;
  const width = columnWidth(w);
  const a = w - 2 * INPUT_SIDE;
  return {
    inset: 0,
    left: Math.max(GUTTER, Math.floor((w - width) / 2)),
    width,
    composerRight: INPUT_SIDE + (a + Math.min(INPUT_W, a)) / 2,
  };
}

// Whether the open window (`prev`) must be opened again at `next`: another place or width, or a height
// REFIT_PX or more off. A smaller one waits while the pointer is on it (a removed row would move the rest).
/** @param {Frame | null | undefined} prev @param {Frame | null | undefined} next @param {boolean} [inside] */
export function needsRefit(prev, next, inside = false) {
  if (!prev || !next) return false;
  if (
    prev.drawer !== next.drawer ||
    prev.at?.x !== next.at?.x ||
    prev.at?.y !== next.at?.y ||
    prev.width !== next.width
  )
    return true;
  const d = (next.height ?? 0) - (prev.height ?? 0);
  if (Math.abs(d) < REFIT_PX) return false;
  return d > 0 || !inside;
}

// Where the window goes now (one height: the rows below do not change it; placement keeps the arguments): the shown agent's rows as drawn (layoutGroups: a "Show N more" row counts as a
// group title), the window's size. `expanded`: the open window's groups shown in full.
/** @param {string[]} [expanded] */
export function placeNow(expanded = []) {
  const address = currentAgent()?.address ?? null;
  const d = dataFor(address);
  const items = d ? visible(d.items, shared(removedKey(term(address)))) : [];
  const gs = layoutGroups(items, shared(KEY_COLLAPSED), expanded);
  const rows = gs.reduce((n, g) => n + g.shown.length, 0),
    titles = gs.length + gs.filter((g) => g.rest).length;
  const paneW = /** @type {number | undefined} */ (shared(KEY_WIN_W)) ?? 0;
  const winW = paneW + (sidebarShown() ? /** @type {number} */ (shared(KEY_SIDE_W) ?? 0) : 0);
  return placement(
    winW,
    /** @type {number | undefined} */ (shared("bakery.window.height")) ?? 0,
    rows,
    titles,
    paneW,
    /** @type {number | undefined} */ (shared(KEY_INPUT_H)) ?? 0,
  );
}

// Opens the window at `p`, then closes `old` (a refit): the new one is open before the old one goes, and the old
// one's close() sees that it is no longer the open one. No `key`: Herdr opens a keyed window where that key's
// window was (dropped there, or the one it replaces), not at `p.at`.
/** @param {Frame} p @param {Record<string, any>} [extra] @param {string | null | undefined} [old] */
export function openPanel(p, extra = {}, old = null) {
  if (shared(KEY_RUN) !== RUN) setShared(KEY_RUN, RUN);
  setShared(KEY_FRAME, p);
  const id = openRoute(
    "resources.panel",
    { drawer: p.drawer, ...extra },
    { at: p.at, width: p.width, height: p.height },
  );
  setShared(KEY_OPEN, id);
  if (old && old !== id) closeOverlay(old);
}

export const panelOpen = () => Boolean(shared(KEY_OPEN)) && shared(KEY_RUN) === RUN;

// ⌘⇧R and the bar's button: open the window, or close it when it is open.
export function toggleResources() {
  const open = /** @type {string | null | undefined} */ (shared(KEY_OPEN));
  if (open && panelOpen()) {
    setShared(KEY_OPEN, null);
    closeOverlay(open);
    return;
  }
  if (open) closeOverlay(open); // left from before a restart
  setShared(KEY_SCOPE, shared(KEY_SCOPE) ?? "agent");
  openPanel(placeNow());
}
