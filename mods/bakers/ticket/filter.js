// ticket/filter: the tree's filter: My runs, Mine, State, Label, Type and Project, AND-ed; several states are
// OR-ed. The chosen filter is
// shared (so the status item and menus agree); it holds names, flags and a project's uuid only, no ticket content.
// This module draws nothing.
import { shared } from "herdr";
import { share } from "../core/signal.js";
import { listFor } from "./list/index.js";
import { EPIC, onMyRunner, STATES } from "./rules.js";

/**
 * @typedef {{ myRuns: boolean, mine: boolean, states: string[], label: string | null, type: string | null,
 *   project: string | null }} Filter
 * states: some of STATES, none for all open, or "closed" alone (the server list); project: a uuid.
 */

/** @type {Filter} */
export const DEFAULT_FILTER = {
  myRuns: false,
  mine: false,
  states: [],
  label: null,
  type: null,
  project: null,
};

/** The states of a saved filter; one saved by an older version has one, "open" for all.
 *  @param {{ states?: unknown, state?: unknown }} saved @returns {string[]} */
function savedStates({ states, state }) {
  const all = Array.isArray(states) ? states : typeof state === "string" ? [state] : [];
  return all.includes("closed") ? ["closed"] : STATES.filter((s) => all.includes(s));
}

/** @returns {Filter} */
export function currentFilter() {
  const saved = /** @type {any} */ (shared("bakers.filter") ?? {});
  const { state: _old, ...rest } = saved;
  return { ...DEFAULT_FILTER, ...rest, states: savedStates(saved) };
}

/** The states once one is chosen: added, or let go when it was on. Recently closed stands alone, as the
 *  server lists it; "open" lets go of all. @param {Filter} f @param {string} s @returns {string[]} */
export function toggleState(f, s) {
  if (s === "open") return [];
  if (f.states.includes(s)) return f.states.filter((v) => v !== s);
  return s === "closed" ? [s] : STATES.filter((v) => v === s || f.states.includes(v));
}

/** Whether the server's list of closed tickets is asked for. @param {Filter} f */
export const listsClosed = (f) => f.states.includes("closed");

/** @param {Partial<Filter>} patch */
export const setFilter = (patch) => share("bakers.filter", { ...currentFilter(), ...patch });

/** Whether the search finds a record by its identifier or title.
 *  @param {any} r @param {string} query trimmed, lower case */
export const matches = (r, query) =>
  [r.id, r.title].some((v) =>
    String(v ?? "")
      .toLowerCase()
      .includes(query),
  );

export const cap = (/** @type {string} */ s) => s.charAt(0).toUpperCase() + s.slice(1);

/** @typedef {{ uuid?: string, name: string, names?: string[] }} User the signed-in user; names: every name the assignee may show */
/**
 * @typedef {{ labels: string[], types: string[], names?: Record<string, string>, error: unknown }} Catalog
 * the workspace's labels and ticket types (ticket/repository.js listCatalog), names: term uuid
 * -> name; error when it could not be read
 */

/** Whether a record is assigned to the user, by any of the user's names. @param {any} r @param {User} user */
const assignedTo = (r, user) =>
  r.assignee != null && (user.names ?? [user.name]).includes(r.assignee);

/** Mine is disabled without a signed-in user, so it neither filters nor counts as active; My runs
 *  then matches nothing.
 *  @param {Filter} f @param {User | null} user */
export const isActive = (f, user) =>
  f.myRuns ||
  (f.mine && user != null) ||
  f.states.length > 0 ||
  f.label !== DEFAULT_FILTER.label ||
  f.type !== DEFAULT_FILTER.type ||
  f.project !== DEFAULT_FILTER.project;

/** The list that runs for a filter: the closed server list, My runs for its sort, else open. @param {Filter} f */
export function listForFilter(f) {
  if (listsClosed(f)) return listFor("closed");
  return listFor(f.myRuns ? "my-runs" : "open");
}

/**
 * The records every part of the filter lets through. An epic passes only as the chosen type, or with
 * `epics`, as for a search.
 * @param {any[]} records @param {Filter} f @param {{ user: User | null, epics?: boolean }} o
 */
export function applyFilter(records, f, { user, epics = false }) {
  return records.filter(
    (r) =>
      (!f.myRuns || onMyRunner(r, user)) &&
      (!f.mine || user == null || assignedTo(r, user)) &&
      (!f.states.length || listsClosed(f) || f.states.includes(r.state)) &&
      (f.label === null || (r.labels ?? []).includes(f.label)) &&
      (f.type === null ? epics || r.type !== EPIC : r.type === f.type) &&
      (f.project === null || r.project === f.project),
  );
}

/**
 * The counts next to the controls: for each choice, the open records the list would show with
 * that choice and the other active parts of the filter. Recently closed lists the server's
 * records, which these counts cannot see, so they then count as if no part were active.
 * @param {any[]} records @param {User | null} user @param {Filter} [filter] @param {Catalog | null} [catalog]
 */
export function counts(records, user, filter = DEFAULT_FILTER, catalog = null) {
  const base = listsClosed(filter) ? DEFAULT_FILTER : filter;
  const open = records.filter((r) => !r.closed);
  const n = (/** @type {Partial<Filter>} */ patch) =>
    applyFilter(open, { ...base, ...patch }, { user }).length;
  const { labels, types } = choices(records, catalog);
  return {
    myRuns: n({ myRuns: true }),
    mine: user ? n({ mine: true }) : null,
    open: n({ states: [] }),
    states: Object.fromEntries(STATES.map((s) => [s, n({ states: [s] })])),
    labels: Object.fromEntries(labels.map((v) => [v, n({ label: v })])),
    types: Object.fromEntries(types.map((v) => [v, n({ type: v })])),
    projects: Object.fromEntries(
      [...new Set(open.map((r) => r.project).filter(Boolean))].map((v) => [v, n({ project: v })]),
    ),
  };
}

/**
 * Orders label and type names without regard to case ("Question" among the lowercase ones).
 * Compares lowercased names itself: Herdr's QuickJS ignores localeCompare's locale and options.
 * @param {string} a @param {string} b
 */
export const byName = (a, b) => {
  const x = a.toLowerCase();
  const y = b.toLowerCase();
  return x < y ? -1 : x > y ? 1 : a < b ? -1 : a > b ? 1 : 0;
};

/**
 * The values of the Label and Type menus: the catalog of the projects' workspaces with
 * those their open records carry, so a value outside the catalog, or every value when the catalog
 * is missing, still shows.
 * @param {any[]} records @param {Catalog | null} [catalog]
 */
export function choices(records, catalog = null) {
  const open = records.filter((r) => !r.closed);
  const sorted = (/** @type {Iterable<string>} */ v) => [...new Set(v)].sort(byName);
  return {
    labels: sorted([...(catalog?.labels ?? []), ...open.flatMap((r) => r.labels ?? [])]),
    types: sorted([...(catalog?.types ?? []), ...open.map((r) => r.type).filter(Boolean)]),
  };
}

/** The projects as the filter names them, by name: with its workspace while there are several.
 *  @param {import("../project/model.js").Project[]} projects @returns {Map<string, string>} by uuid */
export function projectNames(projects) {
  const several = new Set(projects.map((p) => p.workspace?.uuid)).size > 1;
  return new Map(
    [...projects]
      .sort((a, b) => byName(a.name, b.name))
      .map((p) => [p.uuid, several && p.workspace ? `${p.name} · ${p.workspace.name}` : p.name]),
  );
}

/**
 * Why a Label, Type or Project menu, or the label picker, has no value to offer: the catalog is still
 * loading, could not be read, or holds none. Shown as a disabled row, never a bare empty menu.
 * @param {"label" | "type" | "project"} field @param {{ error: unknown } | null} catalog
 */
export function noValues(field, catalog) {
  const what = `${field}s`;
  if (!catalog) return `Loading ${what}`;
  if (catalog.error) {
    const e = /** @type {any} */ (catalog.error);
    return `${cap(what)} could not be loaded: ${e?.message ?? e}`;
  }
  return field === "project" ? "No project has open tickets" : `No ${what} in this workspace`;
}
