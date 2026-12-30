// ticket/presenter/filter: the tree's filter in words: the dropdown's kinds and their values, and the
// chips of what is on. My runs has its own button.
import { DEFAULT_FILTER, noValues } from "../filter.js";
import { STATES } from "../rules.js";

/** @typedef {import("../filter.js").Filter} Filter */
/** @typedef {"state" | "label" | "type" | "mine"} Kind */
/**
 * @typedef {{ key: string, label: string, hint?: string, current?: boolean, disabled?: boolean,
 *   api?: boolean, separator?: boolean, kind?: Kind, patch?: Partial<Filter> }} FilterRow
 *   a row of ui/components/menu.js that leads to a kind's values or sets a part of the filter
 */

const cap = (/** @type {string} */ s) => s.charAt(0).toUpperCase() + s.slice(1);

/** @type {{ kind: Kind, label: string, search: boolean }[]} the kinds in their order; search: its values
 *  are many */
const KINDS = [
  { kind: "state", label: "State", search: false },
  { kind: "label", label: "Label", search: true },
  { kind: "type", label: "Type", search: true },
  { kind: "mine", label: "Mine", search: false },
];
/** @param {Kind} kind */
export const kindOf = (kind) => KINDS.find((k) => k.kind === kind) ?? KINDS[0];

const stateName = (/** @type {string} */ s) => (s === "closed" ? "Recently closed" : cap(s));

/** What is chosen of a kind, in words; null when it filters nothing. @param {Filter} f @param {Kind} kind
 *  @param {unknown} user */
function chosen(f, kind, user) {
  if (kind === "mine") return f.mine && user ? "On" : null;
  if (kind === "state") return f.state === DEFAULT_FILTER.state ? null : stateName(f.state);
  return f[kind];
}

/** The active filters, each with what lets go of it alone. @param {Filter} f @param {unknown} user
 *  @returns {{ kind: Kind, label: string, patch: Partial<Filter> }[]} */
export const filterChips = (f, user) =>
  KINDS.flatMap(({ kind, label }) => {
    const value = chosen(f, kind, user);
    if (value === null) return [];
    return [
      {
        kind,
        label: kind === "mine" ? label : `${label}: ${value}`,
        patch: { [kind]: DEFAULT_FILTER[kind] },
      },
    ];
  });

/** The first step: the kinds with what is chosen and, while a filter is on, Clear.
 *  @param {Filter} f @param {unknown} user @returns {FilterRow[]} */
export function filterKinds(f, user) {
  const rows = KINDS.map(({ kind, label }) => {
    const value = chosen(f, kind, user);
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
  return rows.some((r) => r.current) || f.myRuns
    ? [...rows, { key: "clear", label: "Clear", patch: DEFAULT_FILTER, separator: true }]
    : rows;
}

/**
 * The second step: a kind's values with the tickets each would leave. One chosen again is let go.
 * @param {Kind} kind @param {Filter} f @param {ReturnType<typeof import("../filter.js").counts>} n
 * @param {{ labels: string[], types: string[] }} values
 * @param {import("../filter.js").Catalog | null} catalog @param {string} query what is typed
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
  if (kind === "state")
    return ["open", ...STATES, "closed"].map((s) => ({
      key: s,
      label: stateName(s),
      hint: s === "closed" ? undefined : String(s === "open" ? n.open : n.states[s]),
      current: f.state === s,
      patch: { state: s },
    }));
  const options = values[kind === "label" ? "labels" : "types"];
  const count = n[kind === "label" ? "labels" : "types"];
  const q = query.trim().toLowerCase();
  const found = options.filter((v) => v.toLowerCase().includes(q));
  if (!found.length)
    return [
      {
        key: "none",
        label: options.length ? `No ${kind} matches "${query.trim()}"` : noValues(kind, catalog),
        disabled: true,
      },
    ];
  return found.map((v) => ({
    key: `value-${v}`,
    label: v,
    hint: String(count[v]),
    current: f[kind] === v,
    patch: { [kind]: f[kind] === v ? null : v },
  }));
}
