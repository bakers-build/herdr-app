// ticket/presenter/filter: the tree's filter in words: the menu's rows (Mine, State, Label, Type and,
// while one is on, Clear) and what the button says of the ones chosen. My runs has its own button.
import { DEFAULT_FILTER, noValues } from "../filter.js";
import { STATES } from "../rules.js";

/** @typedef {import("../filter.js").Filter} Filter */

const cap = (/** @type {string} */ s) => s.charAt(0).toUpperCase() + s.slice(1);
/** @param {Partial<Filter>} patch */
const by = (patch) => ["ticket.filter", patch];

/** The chosen parts, or null when none is. @param {Filter} f @param {unknown} user */
export function filterLabel(f, user) {
  const parts = [
    f.mine && user ? "Mine" : null,
    f.state === "open" ? null : f.state === "closed" ? "Recently closed" : cap(f.state),
    f.label,
    f.type,
  ].filter(Boolean);
  return parts.length ? parts.join(", ") : null;
}

/**
 * @param {Filter} f @param {ReturnType<typeof import("../filter.js").counts>} n
 * @param {{ labels: string[], types: string[] }} values
 * @param {import("../filter.js").Catalog | null} catalog @param {unknown} user
 * @returns {{ label: string, action?: any[], hint?: string, current?: boolean, disabled?: boolean,
 *   separator?: boolean, heading?: boolean, api?: boolean }[]} rows of ui/components/menu.js
 */
export function filterItems(f, n, values, catalog, user) {
  /** @param {string} label @param {number} count @param {Partial<Filter>} patch @param {boolean} on */
  const row = (label, count, patch, on) => ({
    label,
    hint: String(count),
    action: by(patch),
    current: on,
  });
  /** A value chosen again is let go. @param {"label" | "type"} field @param {string[]} options
   *  @param {Record<string, number>} count */
  const anyOf = (field, options, count) => [
    { label: cap(field), heading: true, disabled: true },
    ...(options.length ? [] : [{ label: noValues(field, catalog), disabled: true }]),
    ...options.map((v) => row(v, count[v], { [field]: f[field] === v ? null : v }, f[field] === v)),
  ];
  return [
    user
      ? row("Mine", n.mine ?? 0, { mine: !f.mine }, f.mine)
      : { label: "Mine", disabled: true, api: true },
    { label: "State", heading: true, disabled: true },
    row("Open", n.open, { state: "open" }, f.state === "open"),
    ...STATES.map((s) => row(cap(s), n.states[s], { state: s }, f.state === s)),
    { label: "Recently closed", action: by({ state: "closed" }), current: f.state === "closed" },
    ...anyOf("label", values.labels, n.labels),
    ...anyOf("type", values.types, n.types),
    ...(filterLabel(f, user) || f.myRuns
      ? [{ label: "Clear", action: by(DEFAULT_FILTER), separator: true }]
      : []),
  ];
}
