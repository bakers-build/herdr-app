// ticket/presenter/tree: the rows of the tree in the sidebar: the projects by name, below an unfolded
// one its tickets, the newest created first. An epic is no row, unless the search or the filter Type names it; its
// project is one, for its overview lists it. A filter or a search leaves what matches; it folds and
// unfolds nothing.
import { toMs } from "../../core/format.js";
import { applyFilter, byName, DEFAULT_FILTER, isActive, listsClosed, matches } from "../filter.js";
import { EPIC, onMyRunner } from "../rules.js";

/**
 * @typedef {{ kind: "project", uuid: string, name: string, workspace: string | null, open: number,
 *   running: number | null, mine: boolean, unfolded: boolean, named: boolean, pinned: boolean }} ProjectRow open: how many tickets it lists,
 *   also folded, before the dot narrows them; running: those of them with an active run of the user, null
 *   without a dot; mine: whether the dot is on, which leaves only these;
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

/** The number in an identifier. @param {any} r */
const numberOf = (r) => Number(String(r.id).split("-").at(-1)) || 0;

/** The newest created first; of one time the higher number, so that no change moves a ticket.
 *  @param {any[]} records */
const inOrder = (records) =>
  [...records].sort(
    (a, b) =>
      (toMs(b.created) ?? 0) - (toMs(a.created) ?? 0) ||
      numberOf(b) - numberOf(a) ||
      (a.uuid < b.uuid ? -1 : 1),
  );

/** The row a ticket stands under. @param {Project[]} projects @returns {(r: any) => string} */
function groupOf(projects) {
  const known = new Set(projects.map((p) => p.uuid));
  return (r) => (known.has(r.project) ? r.project : OTHER);
}

/** The projects with an active run of the user, whatever the filter or a search hides. An epic's counts
 *  while the filter lists epics. @param {{ projects: Project[], records: any[],
 *   filter: import("../filter.js").Filter, user: import("../filter.js").User | null }} o
 *  @returns {Set<string>} */
export function myProjects({ projects, records, filter, user }) {
  const listed = { ...DEFAULT_FILTER, type: filter.type === EPIC ? EPIC : null };
  const mine = applyFilter(records, listed, { user }).filter((r) => onMyRunner(r, user));
  return new Set(mine.map(groupOf(projects)));
}

/**
 * @param {{ projects: Project[], records: any[], filter: import("../filter.js").Filter,
 *   query: string, user: import("../filter.js").User | null, unfolded: string[], pins?: string[],
 *   pinnedOnly?: boolean, onlyMine?: string[] }} o
 *   records: the open tickets, or with the state "closed" the closed ones read so far; pins: the pinned
 *   projects; pinnedOnly: leaves only these, but for a search, which looks in all;
 *   onlyMine: the projects whose dot is on (my-dot.js)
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
  onlyMine = [],
}) {
  const q = query.trim().toLowerCase();
  const only = pinnedOnly && !q;
  const closed = listsClosed(filter);
  const several = new Set(projects.map((p) => p.workspace?.uuid)).size > 1;
  const group = groupOf(projects);
  /** @type {Map<string, any[]>} */
  const by = new Map();
  for (const r of applyFilter(records, filter, { user, epics: Boolean(q) })) {
    if (r.closed && !closed) continue;
    const key = group(r);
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
    const on = !closed && onlyMine.includes(uuid); // a closed ticket has no active run
    const mine = shown.filter((r) => onMyRunner(r, user));
    /** @type {ProjectRow} */
    const project = {
      kind: "project",
      uuid,
      name,
      workspace,
      open: shown.length,
      // switched on it stays, also with none left to show: else nothing could switch it off
      running: mine.length || on ? mine.length : null,
      mine: on,
      unfolded: open,
      named,
      pinned,
    };
    const listed = on ? mine : shown;
    const tickets = (closed ? listed : inOrder(listed)).map(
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
    if (q) first ??= named ? project : (tickets[0] ?? null);
    rows.push(project, ...(open ? tickets : []));
  }
  const count = rows.filter((r) => r.kind === "project" && r.uuid !== OTHER).length;
  return { rows, first, projects: count };
}
