// ticket/presenter/tree: the rows of the tree in the sidebar: the projects by name, below an unfolded
// one its tickets in workflow order. A filter or a search leaves what matches and unfolds it for as
// long as it is on.
import { applyFilter, byName, isActive, matches } from "../filter.js";
import { ALL_STATES } from "../rules.js";

/**
 * @typedef {{ kind: "project", uuid: string, name: string, workspace: string | null, open: number,
 *   unfolded: boolean, fixed: boolean, named: boolean }} ProjectRow open: how many tickets it lists;
 *   workspace: only with several; fixed: a filter or search unfolds it; named: the search found it itself
 * @typedef {{ kind: "ticket", id: string, uuid: string, project: string, state: string,
 *   title: string }} TicketRow
 * @typedef {ProjectRow | TicketRow} Row
 * @typedef {import("../../project/model.js").Project} Project
 */

/** Stands for the project of tickets whose project is not known. */
export const OTHER = "other";

/** Whether the search finds a project by itself. @param {Project} p @param {string} q
 *  @param {boolean} several more than one workspace */
const found = (p, q, several) =>
  [p.name, p.key, several ? p.workspace?.name : ""].some((v) =>
    (v ?? "").toLowerCase().includes(q),
  );

/** Tickets in workflow order; those of one state stay as they were read. @param {any[]} records */
const inOrder = (records) =>
  [...records].sort((a, b) => ALL_STATES.indexOf(a.state) - ALL_STATES.indexOf(b.state));

/**
 * @param {{ projects: Project[], records: any[], filter: import("../filter.js").Filter,
 *   query: string, user: import("../filter.js").User | null, unfolded: string[] }} o
 *   records: the open tickets, or with the state "closed" the closed ones read so far
 * @returns {{ rows: Row[], matches: number | null }} matches: null without a filter and a search
 */
export function treeRows({ projects, records, filter, query, user, unfolded }) {
  const q = query.trim().toLowerCase();
  const on = Boolean(q) || isActive(filter, user);
  const closed = filter.state === "closed";
  const several = new Set(projects.map((p) => p.workspace?.uuid)).size > 1;
  const known = new Set(projects.map((p) => p.uuid));
  /** @type {Map<string, any[]>} */
  const by = new Map();
  for (const r of applyFilter(records, filter, { user })) {
    if (r.closed && !closed) continue;
    const key = known.has(r.project) ? r.project : OTHER;
    by.set(key, [...(by.get(key) ?? []), r]);
  }
  const groups = [
    ...[...projects]
      .sort((a, b) => byName(a.name, b.name))
      .map((p) => ({
        uuid: p.uuid,
        name: p.name,
        workspace: several ? (p.workspace?.name ?? null) : null,
        named: Boolean(q) && found(p, q, several),
      })),
    { uuid: OTHER, name: "Other", workspace: null, named: false },
  ];
  /** @type {Row[]} */
  const rows = [];
  let count = 0;
  for (const { uuid, name, workspace, named } of groups) {
    const all = by.get(uuid) ?? [];
    const hits = q ? all.filter((r) => matches(r, q)) : all;
    if (!hits.length && !named) continue;
    count += hits.length;
    const shown = hits.length ? hits : all;
    const fixed = on && hits.length > 0;
    const open = fixed || unfolded.includes(uuid);
    rows.push({
      kind: "project",
      uuid,
      name,
      workspace,
      open: shown.length,
      unfolded: open,
      fixed,
      named,
    });
    if (!open) continue;
    for (const r of closed ? shown : inOrder(shown))
      rows.push({
        kind: "ticket",
        id: r.id,
        uuid: r.uuid,
        project: uuid,
        state: r.state,
        title: r.title ?? "",
      });
  }
  return { rows, matches: on ? count : null };
}
