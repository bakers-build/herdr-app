// resources/presenter/groups: what the Resources window shows of an agent's list: the groups, which rows are new
// or taken off, the answer merged into the list, and the empty window's words.
import { shared, setShared } from "herdr";
import { machineOf } from "../../shell/state.js";

/** A `res` line of the helper's answer (docs/protocol.md): a JSON line, read as it comes.
 *  @typedef {Record<string, any>} Item */
/** @typedef {{ id: string, label: string, kinds: string[], exts?: string[], icon?: string }} Group */
/** A group as the window draws it (layoutGroups).
 *  @typedef {Group & { items: Item[], collapsed: boolean, shown: Item[], rest: number }} LaidGroup */
/** How far a load in parts is.
 *  @typedef {{ read: number, size: number }} Loading */
/** One agent's list.
 *  @typedef {{ terminal: string, cursor: any, items: Item[], at: number, error?: string, loading?: Loading }} ResData */

export const KEY_COLLAPSED = "bakery.res.collapsed";
export const ROW_LIMIT = 30; // rows drawn a group before "Show N more"

// A doc's group comes from its file's extension (any case; the helper says kind "doc" for all of them); a doc of
// another kind of file is in Other docs. `icon`: its rows' icon.
/** @type {Group[]} */
export const GROUPS = [
  { id: "markdown", label: "Markdown", kinds: ["doc"], exts: ["md"], icon: "doc" },
  { id: "web", label: "Web pages", kinds: ["doc"], exts: ["html", "htm"], icon: "globe" },
  { id: "pdfs", label: "PDFs", kinds: ["doc"], exts: ["pdf"], icon: "file-text" },
  { id: "images", label: "Images", kinds: ["doc"], exts: ["png", "svg"], icon: "image" },
  { id: "otherdocs", label: "Other docs", kinds: ["doc"], icon: "doc" },
  { id: "artifacts", label: "Artifacts", kinds: ["artifact"] },
  { id: "github", label: "PRs & CI", kinds: ["pr", "issue", "ci"] },
  { id: "commands", label: "Commands", kinds: ["cmd"] },
  { id: "links", label: "Links", kinds: ["link", "local"] },
];
// The row actions' icons (Lucide, ISC: RECIPE.md "Art").
export const ACT_ICONS = { jump: "message", copy: "copy", remove: "eye-off" };
/** @type {Record<string, string>} */
const ICON = {
  doc: "doc",
  artifact: "grid",
  pr: "branch",
  issue: "branch",
  ci: "refresh",
  local: "terminal",
  link: "link",
  cmd: "terminal",
};
// "md" for "/p/Plan.MD"; "" without one (a dot in a folder or at the start of the name is not one).
/** @param {unknown} target */
export function extOf(target) {
  const name = /** @type {string} */ (
    String(target ?? "")
      .split(/[\\/]/)
      .pop()
  );
  const i = name.lastIndexOf(".");
  return i > 0 ? name.slice(i + 1).toLowerCase() : "";
}
const BY_EXT = new Map(GROUPS.flatMap((g) => (g.exts ?? []).map((x) => [x, g.id])));
const BY_KIND = new Map(
  GROUPS.filter((g) => !g.exts && g.id !== "otherdocs").flatMap((g) =>
    g.kinds.map((k) => [k, g.id]),
  ),
);
// The id of the group an item is in (null: none).
/** @param {Item | null | undefined} item */
export function groupOf(item) {
  if (item?.kind === "doc") return BY_EXT.get(extOf(item.target)) ?? "otherdocs";
  return BY_KIND.get(item?.kind) ?? null;
}
/** @type {Map<string | null, string | undefined>} */
const GROUP_ICON = new Map(GROUPS.map((g) => [g.id, g.icon]));
/** @param {Item} item */
export const iconOf = (item) =>
  (item.kind === "doc" ? GROUP_ICON.get(groupOf(item)) : ICON[item.kind]) ?? "link";

/** @param {Item} a @param {Item} b */
const byNewest = (a, b) => (b.last_ts ?? -Infinity) - (a.last_ts ?? -Infinity);

// The next data from an answer: all of it when `full` (or another agent), else the new lines merged in by id.
// An answer with an error keeps what was there.
// The helper on the agent's machine cannot list them: an older one (no `resources` there) or none. Shown as a hint
// in place of "No resources yet". Another error keeps what was there. A helper there from before `resources` has
// the same protocol and version, so the helper here forwards its answer as it is: `usage` (an unknown command). Here
// `usage` is not that: the version line said this helper has the command.
/** @type {Record<string, string>} */
const HELPER_HINT = { remote_helper_outdated: "old", remote_helper_missing: "missing" };
/** @param {ResData | null | undefined} prev @param {string} terminal @param {import("../../core/helper.js").Answer | null | undefined} answer @param {number} [at] @returns {ResData | null | undefined} */
export function applyAnswer(prev, terminal, answer, at = Date.now()) {
  const code = answer?.error?.code;
  const hint =
    HELPER_HINT[/** @type {string} */ (code)] ??
    (code === "usage" && machineOf(terminal) ? "old" : undefined);
  if (hint)
    return prev?.terminal === terminal && prev.error === hint
      ? prev
      : { terminal, cursor: null, items: [], at, error: hint };
  // The log cannot be read: what was there stays; with nothing there, the window says so.
  // A load in parts keeps its place (its cursor), also with nothing found yet.
  if (code === "read")
    return prev?.terminal === terminal &&
      (prev.items.length || prev.loading || prev.error === "unreadable")
      ? prev
      : { terminal, cursor: null, items: [], at, error: "unreadable" };
  if (answer?.error || !answer?.end) return prev ?? null;
  const lines = (answer.lines ?? []).filter((l) => l.type === "res" && l.id);
  const full = answer.end.full !== false || !prev || prev.terminal !== terminal;
  // No log for this agent (no cursor, nothing listed).
  if (full && !lines.length && (answer.end.cursor ?? null) === null) {
    return prev?.terminal === terminal && prev.error === "nolog"
      ? prev
      : { terminal, cursor: null, items: [], at, error: "nolog" };
  }
  // A load in parts not done: the bytes read so far (from the end) and the log's size.
  const more =
    answer.end.more === true && answer.end.size > 0
      ? { loading: { read: Number(answer.end.read) || 0, size: Number(answer.end.size) } }
      : {};
  // Nothing new: the same list (the same array, so a compare is one ===).
  if (!full && !lines.length) {
    const cursor = answer.end.cursor ?? null;
    return cursor === prev.cursor && !prev.error && !prev.loading
      ? prev
      : { terminal, cursor, items: prev.items, at };
  }
  /** @type {Item[]} */
  let items;
  if (full) items = lines;
  else {
    const by = new Map(prev.items.map((i) => [i.id, i]));
    for (const l of lines) by.set(l.id, l);
    items = [...by.values()];
  }
  items = items.map(({ type: _t, ...rest }) => rest).sort(byNewest);
  return { terminal, cursor: answer.end.cursor ?? null, items, at, ...more };
}

// Whether two lists draw the same: the same items, in the same order, with the same fields.
/** @param {Item[] | null | undefined} a @param {Item[] | null | undefined} b */
export function sameItems(a, b) {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i],
      y = b[i];
    if (x === y) continue;
    const kx = Object.keys(x);
    if (kx.length !== Object.keys(y).length) return false;
    for (const k of kx) {
      if (x[k] === y[k]) continue;
      if (typeof x[k] !== "object" || JSON.stringify(x[k]) !== JSON.stringify(y[k])) return false;
    }
  }
  return true;
}

/** @param {Item[] | null | undefined} items */
export const newest = (items) => (items ?? []).reduce((m, i) => Math.max(m, i.last_ts ?? 0), 0);

// The removed list as [{ id, last_ts }] (a bare id: last_ts null, removed for good).
/** @param {unknown} list @returns {{ id: string, last_ts?: number | null }[]} */
export function removedOf(list) {
  return (Array.isArray(list) ? list : [])
    .map((r) => (typeof r === "string" ? { id: r, last_ts: null } : r))
    .filter((r) => r?.id);
}

// Removed and not mentioned since.
/** @param {Item} item @param {{ id: string, last_ts?: number | null }[]} removed */
export function isRemoved(item, removed) {
  const r = /** @type {{ id: string, last_ts?: number | null }} */ (
    removed.find((x) => x.id === item.id)
  );
  return (
    Boolean(r) &&
    (r.last_ts === null || r.last_ts === undefined || (item.last_ts ?? 0) <= r.last_ts)
  );
}

/** @param {Item[] | null | undefined} items @param {unknown} removed */
export function visible(items, removed) {
  const rm = removedOf(removed);
  return (items ?? []).filter((i) => !isRemoved(i, rm));
}

/** @param {Item} item @param {number | null | undefined} seen */
export const isNew = (item, seen) =>
  seen !== null && seen !== undefined && (item.last_ts ?? 0) > seen;

/** @param {Item[] | null | undefined} items @param {number | null | undefined} seen @param {unknown} removed */
export function badgeCount(items, seen, removed) {
  return visible(items, removed).filter((i) => isNew(i, seen)).length;
}

/** @param {Item[]} items */
export function grouped(items) {
  /** @type {Map<string | null, Item[]>} */
  const by = new Map(GROUPS.map((g) => [g.id, []]));
  for (const i of items) by.get(groupOf(i))?.push(i);
  return GROUPS.map((g) => ({ ...g, items: /** @type {Item[]} */ (by.get(g.id)) })).filter(
    (g) => g.items.length,
  );
}

// The groups as the window draws them: `shown` the rows drawn (none when folded; ROW_LIMIT unless the group is in
// `expanded`), `rest` the ones under "Show N more". `collapsed`, `expanded`: group ids. Both the window and its
// height use it; a filter (by time, later) goes before it.
/** @param {Item[]} items @param {unknown} [collapsed] @param {string[]} [expanded] @param {number} [limit] @returns {LaidGroup[]} */
export function layoutGroups(items, collapsed = [], expanded = [], limit = ROW_LIMIT) {
  const folded = new Set(Array.isArray(collapsed) ? collapsed : []),
    open = new Set(expanded ?? []);
  return grouped(items).map((g) => {
    if (folded.has(g.id)) return { ...g, collapsed: true, shown: [], rest: 0 };
    const shown = open.has(g.id) ? g.items : g.items.slice(0, limit);
    return { ...g, collapsed: false, shown, rest: g.items.length - shown.length };
  });
}

// Folds the group, or unfolds it (for every agent; kept over a restart).
/** @param {string} id */
export function toggleGroup(id) {
  const now = /** @type {string[]} */ (
    Array.isArray(shared(KEY_COLLAPSED)) ? shared(KEY_COLLAPSED) : []
  );
  setShared(KEY_COLLAPSED, now.includes(id) ? now.filter((x) => x !== id) : [...now, id]);
}

// "now", "4m", "3h", "2d".
/** @param {number | null | undefined} ms @param {number} [now] */
export function ago(ms, now = Date.now()) {
  if (!ms) return "";
  const s = Math.max(0, (now - ms) / 1000);
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
}

// The empty window's title and line: no agent, the helper there cannot list them (`error`), or nothing yet.
// `d`: the agent's list (null: no answer yet). "No resources yet" only once all of the log is read.
/** @param {string | null | undefined} address @param {string | null | undefined} [error] @param {ResData | null} [d] @returns {string[]} */
export function emptyText(address, error = null, d = undefined) {
  const m = machineOf(address) ?? "this machine";
  if (!address) return ["No agent here", "Open an agent's tab to see what it pointed you to."];
  if (error === "old")
    return [
      "Helper too old",
      `The Flockbook helper on ${m} is too old to list resources. Update it to see them here.`,
    ];
  if (error === "missing")
    return [
      "No helper there",
      `${m} has no Flockbook helper yet. Install it from the chat to see resources here.`,
    ];
  if (error === "nolog")
    return [
      "Can't find this chat's log",
      "Resources show up here once the agent's conversation has a log.",
    ];
  if (error === "unreadable")
    return [
      "Can't read this chat's log",
      "Bakery could not open the agent's log. It tries again in a moment.",
    ];
  if (d?.loading) return ["Reading this chat…", loadingText(d.loading)];
  if (d === null)
    return ["Reading this chat…", "Docs, artifacts and links show up here as they are found."];
  return [
    "No resources yet",
    "Docs, artifacts and links the agent mentions in its replies show up here.",
  ];
}

// How far a load in parts is: "Loading earlier… 35%" (bytes read of the log, rounded down).
/** @param {Loading} loading */
export const loadingText = (loading) =>
  `Loading earlier… ${Math.min(99, Math.floor((loading.read * 100) / loading.size))}%`;
