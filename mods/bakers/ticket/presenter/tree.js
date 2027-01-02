// ticket/presenter/tree: the rows of the tree in the sidebar: the projects by name, below an unfolded
// one its tickets in workflow order. An epic is no row, unless the search or the filter Type names it; its
// project is one, for its overview lists it. A filter or a search leaves what matches; it folds and
// unfolds nothing.
import { applyFilter, byName, isActive, listsClosed, matches } from "../filter.js";
import { ALL_STATES, EPIC } from "../rules.js";

/**
 * @typedef {{ kind: "project", uuid: string, name: string, workspace: string | null, open: number,
 *   running: number, unfolded: boolean, named: boolean, pinned: boolean }} ProjectRow open: how many tickets it lists,
 *   also folded; running: those of them with an active run;
 *   workspace: only with several; named: the search found it itself
 * @typedef {{ kind: "ticket", id: string, uuid: string, project: string,
 *   title: string, runs: import("../../run/model.js").Run[], machine: string | null }} TicketRow
 *   runs: its active ones; machine: the one they are on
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
 *   query: string, user: import("../filter.js").User | null, unfolded: string[], pins?: string[],
 *   pinnedOnly?: boolean }} o
 *   records: the open tickets, or with the state "closed" the closed ones read so far; pins: the pinned
 *   projects; pinnedOnly: leaves only these, but for a search, which looks in all
 * @returns {{ rows: Row[], first: Row | null, projects: number }} first: what a search found first, also
 *   in a folded project; projects: how many of the rows are one
 */
export function treeRows({
  projects,
  records,
  filter,
  query,
  user,
  unfolded,
  pins = [],
  pinnedOnly = false,
}) {
  const q = query.trim().toLowerCase();
  const only = pinnedOnly && !q;
  const closed = listsClosed(filter);
  const several = new Set(projects.map((p) => p.workspace?.uuid)).size > 1;
  const known = new Set(projects.map((p) => p.uuid));
  /** @type {Map<string, any[]>} */
  const by = new Map();
  for (const r of applyFilter(records, filter, { user, epics: Boolean(q) })) {
    if (r.closed && !closed) continue;
    const key = known.has(r.project) ? r.project : OTHER;
    by.set(key, [...(by.get(key) ?? []), r]);
  }
  // the project filter alone leaves its project, whatever it lists
  const resting = !q && !isActive({ ...filter, project: null }, user);
  const withEpics = new Set(
    resting ? records.filter((r) => r.type === EPIC && !r.closed).map((r) => r.project) : [],
  );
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
  /** @type {Row | null} */
  let first = null;
  for (const { uuid, name, workspace, named } of groups) {
    if (filter.project && uuid !== filter.project) continue; // the search may have found it by its name
    const pinned = pins.includes(uuid);
    if (only && !pinned) continue;
    const all = by.get(uuid) ?? [];
    const hits = q ? all.filter((r) => matches(r, q)) : all;
    // a pinned one shows also without a ticket, else its pin would seem lost
    if (!hits.length && !named && !withEpics.has(uuid) && !(only && resting)) continue;
    // found by its name alone it lists what it does without the search
    const shown = hits.length ? hits : all.filter((r) => filter.type || r.type !== EPIC);
    const open = unfolded.includes(uuid);
    /** @type {ProjectRow} */
    const project = {
      kind: "project",
      uuid,
      name,
      workspace,
      open: shown.length,
      running: shown.filter((r) => r.run).length,
      unfolded: open,
      named,
      pinned,
    };
    const tickets = (closed ? shown : inOrder(shown)).map(
      (r) =>
        /** @type {TicketRow} */ ({
          kind: "ticket",
          id: r.id,
          uuid: r.uuid,
          project: uuid,
          title: r.title ?? "",
          runs: r.runs ?? [],
          machine: r.machine ?? null,
        }),
    );
    if (q) first ??= named ? project : tickets[0];
    rows.push(project, ...(open ? tickets : []));
  }
  const listed = rows.filter((r) => r.kind === "project" && r.uuid !== OTHER);
  return { rows, first, projects: listed.length };
}
