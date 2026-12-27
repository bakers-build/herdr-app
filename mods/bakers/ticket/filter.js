// ticket/filter: the Tickets tab's filter: Projects, Machines, My runs, Mine, State, Label and
// Type, AND-ed.
// The chosen filter is shared (so the rail, status item and menus agree); it holds names and
// flags only, no ticket content. The project choice is shared apart from it (bakers.projects,
// project uuids, none = every project): Clear, the rail and the status click keep it. The
// machine choice is apart, too (bakers.machines, machine/state.js), but these three empty it: the
// My runs count they show does not follow it. This module draws nothing.
import { setShared, shared } from "herdr";
import { chosenMachines, NO_MACHINE, setMachineChoice } from "../machine/state.js";
import { currentProjects, pruneProjects, setProjects, toggleProject } from "../project/state.js";
import { listFor } from "./list/index.js";
import { onMyRunner, STATES } from "./rules.js";

/**
 * @typedef {{ myRuns: boolean, mine: boolean, state: string, label: string | null, type: string | null }} Filter
 * state is "open" (all open), one of STATES or "closed" (the server list).
 */

/** @type {Filter} */
export const DEFAULT_FILTER = {
  myRuns: false,
  mine: false,
  state: "open",
  label: null,
  type: null,
};

/** @returns {Filter} */
export const currentFilter = () => ({
  ...DEFAULT_FILTER,
  .../** @type {Partial<Filter>} */ (shared("bakers.filter") ?? {}),
});

/** @param {Partial<Filter>} patch */
export const setFilter = (patch) => setShared("bakers.filter", { ...currentFilter(), ...patch });

export function clearFilter() {
  setMachineChoice([]);
  setShared("bakers.filter", { ...DEFAULT_FILTER });
}

/** My runs and nothing else but the chosen projects: what the rail's and the status item's count
 *  is of. */
export function showMyRuns() {
  setMachineChoice([]);
  setFilter({ ...DEFAULT_FILTER, myRuns: true });
}

export { chosenMachines, currentProjects, pruneProjects, setProjects, toggleProject };

/** Whether a record belongs to the chosen projects. @param {any} r @param {string[]} projects */
const inProjects = (r, projects) => !projects.length || projects.includes(r.project);

/**
 * Whether a record's runner is on a chosen machine, or it has none and No machine is chosen. A
 * runner whose machine is not known is on none of them.
 * @param {any} r @param {string[]} machines @param {MachineOf} machineOf
 */
const onMachines = (r, machines, machineOf) =>
  !machines.length || machines.includes((r.runner ? machineOf(r.runner) : NO_MACHINE) ?? "");

/** @typedef {(runner: string) => string | null} MachineOf the machine a runner is on */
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
 *  @param {Filter} f @param {User | null} user @param {string[]} [projects] the chosen projects
 *  @param {string[]} [machines] the chosen machines */
export const isActive = (f, user, projects = [], machines = []) =>
  projects.length > 0 ||
  machines.length > 0 ||
  f.myRuns ||
  (f.mine && user != null) ||
  f.state !== DEFAULT_FILTER.state ||
  f.label !== DEFAULT_FILTER.label ||
  f.type !== DEFAULT_FILTER.type;

/** The list that runs for a filter: the closed server list, My runs for its sort, else open. @param {Filter} f */
export function listForFilter(f) {
  if (f.state === "closed") return listFor("closed");
  return listFor(f.myRuns ? "my-runs" : "open");
}

/**
 * The records every part of the filter lets through, the chosen projects and machines included.
 * @param {any[]} records @param {Filter} f @param {{ user: User | null, projects?: string[],
 *   machines?: string[], machineOf?: MachineOf }} o
 */
export function applyFilter(
  records,
  f,
  { user, projects = [], machines = [], machineOf = () => null },
) {
  return records.filter(
    (r) =>
      inProjects(r, projects) &&
      onMachines(r, machines, machineOf) &&
      (!f.myRuns || onMyRunner(r, user)) &&
      (!f.mine || user == null || assignedTo(r, user)) &&
      (f.state === "open" || f.state === "closed" || r.state === f.state) &&
      (f.label === null || (r.labels ?? []).includes(f.label)) &&
      (f.type === null || r.type === f.type),
  );
}

/**
 * The counts next to the controls: for each choice, the open records the list would show with
 * that choice and the other active parts of the filter. Recently closed lists the server's
 * records, which these counts cannot see, so they then count as if no part were active.
 * projects: for each project of the records, what choosing that project alone would show.
 * @param {any[]} records @param {User | null} user @param {Filter} [filter] @param {Catalog | null} [catalog]
 * @param {string[]} [projects] the chosen projects @param {string[]} [machines] the chosen machines
 * @param {MachineOf} [machineOf]
 */
export function counts(
  records,
  user,
  filter = DEFAULT_FILTER,
  catalog = null,
  projects = [],
  machines = [],
  machineOf = () => null,
) {
  const base = filter.state === "closed" ? DEFAULT_FILTER : filter;
  const open = records.filter((r) => !r.closed);
  const n = (/** @type {Partial<Filter>} */ patch, chosen = projects) =>
    applyFilter(open, { ...base, ...patch }, { user, projects: chosen, machines, machineOf })
      .length;
  const { labels, types } = choices(records, catalog, projects);
  const own = [...new Set(open.map((r) => r.project).filter(Boolean))];
  return {
    myRuns: n({ myRuns: true }),
    mine: user ? n({ mine: true }) : null,
    open: n({ state: "open" }),
    states: Object.fromEntries(STATES.map((s) => [s, n({ state: s })])),
    labels: Object.fromEntries(labels.map((v) => [v, n({ label: v })])),
    types: Object.fromEntries(types.map((v) => [v, n({ type: v })])),
    projects: Object.fromEntries(own.map((p) => [p, n({}, [p])])),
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
 * The values of the Label and Type menus: the catalog of the chosen projects' workspaces with
 * those their open records carry, so a value outside the catalog, or every value when the catalog
 * is missing, still shows.
 * @param {any[]} records @param {Catalog | null} [catalog] @param {string[]} [projects] the chosen projects
 */
export function choices(records, catalog = null, projects = []) {
  const open = records.filter((r) => !r.closed && inProjects(r, projects));
  const sorted = (/** @type {Iterable<string>} */ v) => [...new Set(v)].sort(byName);
  return {
    labels: sorted([...(catalog?.labels ?? []), ...open.flatMap((r) => r.labels ?? [])]),
    types: sorted([...(catalog?.types ?? []), ...open.map((r) => r.type).filter(Boolean)]),
  };
}

/**
 * Why a Label or Type menu, or the label picker, has no value to offer: the catalog is still
 * loading, could not be read, or holds none. Shown as a disabled row, never a bare empty menu.
 * @param {"label" | "type"} field @param {Catalog | null} catalog
 */
export function noValues(field, catalog) {
  const what = field === "label" ? "labels" : "types";
  if (!catalog) return `Loading ${what}`;
  if (catalog.error) {
    const e = /** @type {any} */ (catalog.error);
    return `${what === "labels" ? "Labels" : "Types"} could not be loaded: ${e?.message ?? e}`;
  }
  return `No ${what} in this workspace`;
}
