// ticket/presenter/filter: the tree's filter in words: the dropdown's kinds and their values, and the kinds
// that are on.
import { byName, cap, DEFAULT_FILTER, noValues, toggleState } from "../filter.js";
import { STATES } from "../rules.js";

/** @typedef {import("../filter.js").Filter} Filter */
/** @typedef {"state" | "label" | "type" | "mine" | "myRuns" | "project"} Kind */
/**
 * @typedef {{ key: string, label: string, hint?: string, current?: boolean, disabled?: boolean,
 *   api?: boolean, separator?: boolean, kind?: Kind, patch?: Partial<Filter> }} FilterRow
 *   a row of ui/components/menu.js that leads to a kind's values or sets a part of the filter
 */

/** @type {{ kind: Kind, label: string, search: boolean }[]} the kinds in their order; search: its values
 *  are many */
const KINDS = [
  { kind: "state", label: "State", search: false },
  { kind: "label", label: "Label", search: true },
  { kind: "type", label: "Type", search: true },
  { kind: "mine", label: "Mine", search: false },
  { kind: "myRuns", label: "My runs", search: false },
  { kind: "project", label: "Project", search: true },
];
/** @param {Kind} kind */
export const kindOf = (kind) => KINDS.find((k) => k.kind === kind) ?? KINDS[0];

const stateName = (/** @type {string} */ s) => (s === "closed" ? "Recently closed" : cap(s));

/** What is chosen of a kind, in words; null when it filters nothing. @param {Filter} f @param {Kind} kind
 *  @param {unknown} user @param {Map<string, string>} projects their names by uuid */
function chosen(f, kind, user, projects) {
  if (kind === "mine") return f.mine && user ? "On" : null;
  if (kind === "myRuns") return f.myRuns ? "On" : null;
  if (kind === "state") return f.states.length ? f.states.map(stateName).join(", ") : null;
  if (kind === "project" && f.project) return projects.get(f.project) ?? "unknown";
  return f[kind];
}

/** A value as the list of the filters that are on says it: a state as part of a sentence.
 *  @param {Filter} f @param {Kind} kind @param {string} value */
function inWords(f, kind, value) {
  if (kind === "mine") return "assigned to me";
  if (kind === "myRuns") return "on my runners";
  if (kind !== "state") return value;
  return f.states
    .map((s) => (s === "review" ? "in review" : stateName(s).toLowerCase()))
    .join(", ");
}

/** The kinds that are on, by name, each with its value and what lets go of it.
 *  @param {Filter} f @param {unknown} user @param {Map<string, string>} projects their names by uuid
 *  @returns {{ kind: Kind, label: string, value: string, patch: Partial<Filter> }[]} */
export const activeFilters = (f, user, projects) =>
  KINDS.flatMap(({ kind, label }) => {
    const value = chosen(f, kind, user, projects);
    if (value === null) return [];
    const part = kind === "state" ? "states" : kind;
    return [
      { kind, label, value: inWords(f, kind, value), patch: { [part]: DEFAULT_FILTER[part] } },
    ];
  }).sort((a, b) => byName(a.label, b.label));

/** How many kinds are on, on their button; null without one. @param {Filter} f @param {unknown} user */
export function activeText(f, user) {
  const n = activeFilters(f, user, new Map()).length;
  return n ? `${n} filter${n === 1 ? "" : "s"}` : null;
}

/** The first step: the kinds with what is chosen.
 *  @param {Filter} f @param {unknown} user @param {Map<string, string>} projects their names by uuid
 *  @returns {FilterRow[]} */
export function filterKinds(f, user, projects) {
  return KINDS.map(({ kind, label }) => {
    const value = chosen(f, kind, user, projects);
    const off = kind === "mine" && !user;
    return {
      key: kind,
      kind,
      label,
      hint: value ?? undefined,
      current: value !== null,
      ...(off ? { disabled: true, api: true } : {}),
    };
  });
}

/**
 * The second step: a kind's values with the tickets each would leave. One chosen again is let go; of the
 * states several can be on.
 * @param {Kind} kind @param {Filter} f @param {ReturnType<typeof import("../filter.js").counts>} n
 * @param {{ labels: string[], types: string[], projects: Map<string, string> }} values projects: names
 *   by uuid, also of those without open tickets, which are not offered
 * @param {{ error: unknown } | null} catalog where the values come from, null while it loads
 * @param {string} query what is typed
 * @returns {FilterRow[]}
 */
export function filterValues(kind, f, n, values, catalog, query) {
  if (kind === "mine")
    return [
      {
        key: "mine",
        label: "Assigned to me",
        hint: String(n.mine ?? 0),
        current: f.mine,
        patch: { mine: !f.mine },
      },
    ];
  if (kind === "myRuns")
    return [
      {
        key: "my-runs",
        label: "On my runners",
        hint: String(n.myRuns),
        current: f.myRuns,
        patch: { myRuns: !f.myRuns },
      },
    ];
  if (kind === "state")
    return ["open", ...STATES, "closed"].map((s) => ({
      key: s,
      label: stateName(s),
      hint: s === "closed" ? undefined : String(s === "open" ? n.open : n.states[s]),
      current: s === "open" ? !f.states.length : f.states.includes(s),
      patch: { states: toggleState(f, s) },
    }));
  const count = n[`${kind}s`];
  /** @type {[string, string][]} each value with its name */
  const options =
    kind === "project"
      ? [...values.projects].filter(([v]) => v in count)
      : values[`${kind}s`].map((v) => [v, v]);
  const q = query.trim().toLowerCase();
  const found = options.filter(([, name]) => name.toLowerCase().includes(q));
  if (!found.length)
    return [
      {
        key: "none",
        label: options.length ? `No ${kind} matches "${query.trim()}"` : noValues(kind, catalog),
        disabled: true,
      },
    ];
  return found.map(([v, name]) => ({
    key: `value-${v}`,
    label: name,
    hint: String(count[v]),
    current: f[kind] === v,
    patch: { [kind]: f[kind] === v ? null : v },
  }));
}
