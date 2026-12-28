// ticket/presenter/project: what the open tickets in memory say about a project: how many there
// are, how many of their runs are active, and the tickets as rows. No read per project: a run on
// a closed ticket is not counted.
import { isClosed, STATES } from "../rules.js";

/** @typedef {{ open: number, runs: number }} Counts */

/** @type {WeakMap<any[], Map<string, Counts>>} the counts of the tickets last read */
const counted = new WeakMap();

/** Each project's counts, one pass per read; a project without open tickets is not in it.
 *  @param {any[]} tickets the store's tickets @returns {Map<string, Counts>} */
export function projectCounts(tickets) {
  const known = counted.get(tickets);
  if (known) return known;
  /** @type {Map<string, Counts>} */
  const by = new Map();
  for (const t of tickets) {
    if (!t.project || isClosed(t)) continue;
    const n = by.get(t.project) ?? { open: 0, runs: 0 };
    n.open += 1;
    n.runs += (t.runs ?? []).filter((/** @type {any} */ r) => !r.closed).length;
    by.set(t.project, n);
  }
  counted.set(tickets, by);
  return by;
}

/** Its place in the workflow; an unknown state comes last. @param {string | null} state */
const place = (state) => {
  const i = STATES.indexOf(state ?? "");
  return i < 0 ? STATES.length : i;
};

/** A project's open tickets in workflow order, each state as the store has it.
 *  @param {any[]} records the store's records @param {string} project
 *  @returns {{ id: string, label: string, note: string }[]} */
export const ticketRows = (records, project) =>
  records
    .filter((r) => r.project === project && !r.closed)
    .map((r, i) => ({ r, i }))
    .sort((a, b) => place(a.r.state) - place(b.r.state) || a.i - b.i)
    .map(({ r }) => ({ id: r.id, label: `${r.id} ${r.title}`, note: r.state ?? "" }));
