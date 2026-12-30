// core/tabs: keyed tabs of registered kinds in the active space. Herdr's TabInfo carries no props
// and run() returns no tab id (herdr.d.ts v0.1.15), so a keyed tab is recognised by its name: the
// kind's `match` pattern (group 1 = key, group 2 = the rest of the name). A kind is registered as
// get("tab", kind) = { route?, props?(key), match? }.
// The preview tab is the key in shared("bakers.preview") = { id, index }, which an older version of the
// mod may have left; index is where the replaced preview stood, applied by reconcile().
import { panes, run, setShared, shared, spaces } from "herdr";
import { all } from "./registry.js";

/** @param {string} name @returns {{ kind: string, key: string, rest: string } | null} */
export function parseName(name) {
  for (const def of all("tab")) {
    const m = def.match?.exec(name ?? "");
    if (m) return { kind: def.id, key: m[1], rest: m[2] };
  }
  return null;
}

function space() {
  return spaces().find((s) => s.active) ?? null;
}

/** The program in a tab: the agent's before another. @param {string} id */
export function programOf(id) {
  const mine = panes().filter((p) => p.tab === id);
  return (mine.find((p) => p.program?.agent) ?? mine[0])?.program;
}

/** A tab's name; one Herdr named itself (tb2) is called by its program.
 *  @param {{ id: string, name: string }} tab */
export const plainName = ({ id, name }) =>
  /^tb\d+$/.test(name) ? (programOf(id)?.name ?? "Terminal") : name;

/** @param {string} kind @returns {{ tab: any, key: string, rest: string }[]} */
export function keyedTabs(kind) {
  return (space()?.tabs ?? []).flatMap((tab) => {
    const p = parseName(tab.name);
    return p && p.kind === kind ? [{ tab, key: p.key, rest: p.rest }] : [];
  });
}

/** The shared preview as written: { id, index }, or null. */
function rawPreview() {
  const p = /** @type {any} */ (shared("bakers.preview"));
  return p && typeof p === "object" && p.id ? p : null;
}

/**
 * The kind of a key: by the preview tab's name, else by the shape of the key. The fallback
 * tries each kind's `match` on `<key> x`, so a kind's `match` must accept `<key> <word>`, and
 * kinds must not overlap (the first registered that matches wins).
 * @param {string} key
 */
function kindOf(key) {
  const open = (space()?.tabs ?? []).flatMap((t) => {
    const p = parseName(t.name);
    return p && p.key === key ? [p.kind] : [];
  });
  if (open[0]) return open[0];
  return all("tab").find((def) => def.match?.test(`${key} x`))?.id ?? null;
}

/** @returns {{ kind: string, key: string, index: number | null } | null} */
export function preview() {
  const p = rawPreview();
  const kind = p ? kindOf(p.id) : null;
  return p && kind ? { kind, key: p.id, index: p.index ?? null } : null;
}

/** Moves a new preview to where the old one stood. */
export function reconcile() {
  const p = preview();
  if (p?.index != null) {
    const o = keyedTabs(p.kind).find((x) => x.key === p.key);
    if (o) {
      if (o.tab.index !== p.index) run("tab.move", { id: o.tab.id, index: p.index });
      setShared("bakers.preview", { id: p.key, index: null });
    }
  }
}

/** Closes the keyed tabs of a kind that match.
 * @param {string} kind @param {(t: { tab: any, key: string, rest: string }) => boolean} pred */
export function closeWhere(kind, pred) {
  for (const o of keyedTabs(kind)) if (pred(o)) run("tab.close", { id: o.tab.id });
}
