// ticket/repository: reading tickets and what belongs to them through JSON:API
// (core/api.js), the only place in the module that reads. Returns model objects.
import { changedSince, inParts, lastChange, me, read, search } from "../core/api.js";
import { isOnline } from "../core/liveness.js";
import { ACTIVE_RUN_STATES, isActiveRun, toRun } from "../run/model.js";
import { nameOf, toComment, toDetail, toTicket, toRelated } from "./model.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** @type {[string, string]} */
const TICKET = ["bb_ticket", "bb_ticket"];
const LIST_INCLUDE = ["labels", "ticket_type"];
/** What the list rows and the store read of a ticket and a run. */
const LIST_FIELDS = {
  "bb_ticket--bb_ticket": [
    "identifier",
    "title",
    "state",
    "labels",
    "frozen",
    "frozen_at",
    "closed",
    "closed_date",
    "created",
    "changed",
    "assignee_name",
    "ticket_type",
    "claim_machine",
    "conductor_id",
    "project_id",
    "blocked_by",
  ],
};
/** A run's own runner tells whose run it is; the ticket may be on another one by now. */
const RUN_INCLUDE = ["conductor_id"];
const RUN_FIELDS = {
  "bb_run--ticket": [
    "drupal_internal__id",
    "state",
    "state_at_start",
    "agent",
    "harness",
    "started_at",
    "closed",
    "closed_date",
    "ticket_id",
    "conductor_id",
  ],
  "bb_conductor--bb_conductor": ["owner_user_id"],
};
/** The comments the panel folds: its newest of each is read with its body, older ones when opened. */
const FOLDED = ["plan", "spec", "summary"];
const COMMENT = "bb_comment--bb_comment";
const COMMENT_META = ["bb_comment_type", "author_name", "created"];
const DETAIL_INCLUDE = [
  "runs",
  "runs.conductor_id", // whose runner each run is on, as listRuns reads it
  "labels",
  "ticket_type",
  "recipe",
  "conductor_id",
  "conductor_id.machine",
  "reviewers",
  "parent_id",
  "parent_id.ticket_type",
  "assignee_user_id",
  "blocked_by",
];

/**
 * The open tickets of every readable project (the server limits the rows to those), with labels,
 * type and project (their runs: listRuns): the base of the open lists. The project choice filters
 * them on the client. The tickets of open tabs come along, closed or not, so their tabs can
 * follow the state.
 * @param {string[]} [tabs] identifiers read besides the open tickets (the selected one)
 */
export async function listOpen(tabs = []) {
  const [open, tabbed] = await Promise.all([
    search(...TICKET, {
      filter: [["closed", "=", false]],
      include: LIST_INCLUDE,
      fields: LIST_FIELDS,
      sort: "-changed",
      limit: 50,
      all: true,
    }),
    tabs.length
      ? search(...TICKET, {
          filter: [["identifier", "IN", tabs]],
          include: LIST_INCLUDE,
          fields: LIST_FIELDS,
          limit: 50,
        })
      : [],
  ]);
  // A ticket changed between two pages comes on both.
  const seen = new Set();
  return [...open, ...tabbed].filter((t) => !seen.has(t.id) && seen.add(t.id)).map(toTicket);
}

/** The active runs of the tickets a condition names; only readTicket reads ended ones. @param {import("../core/api.js").Condition} its */
const findRuns = (its) =>
  search("bb_run", "ticket", {
    filter: [its, ["state", "IN", ACTIVE_RUN_STATES]],
    include: RUN_INCLUDE,
    fields: RUN_FIELDS,
    sort: "id",
    limit: 50,
    all: true,
  });

/** Runs by the uuid of their ticket, each once. @param {any[]} runs */
function byTicket(runs) {
  /** @type {Map<string, any[]>} */
  const found = new Map();
  const seen = new Set();
  for (const r of runs) {
    const ticket = r.ticket_id?.id;
    if (!ticket || !r.state || seen.has(r.id)) continue;
    seen.add(r.id);
    found.set(ticket, [...(found.get(ticket) ?? []), toRun(r)]);
  }
  return found;
}

/**
 * The active runs of the open tickets and of the tickets of open tabs, by ticket uuid, each with
 * the owner of its runner. The ended ones are many times as many and only an open ticket shows them
 * (readTicket). A search of their own: reading them with the tickets is by far the slowest part.
 * @param {string[]} [tabs] identifiers, as for listOpen
 * @returns {Promise<Map<string, any[]>>}
 */
export async function listRuns(tabs = []) {
  const [open, tabbed] = await Promise.all([
    findRuns(["ticket_id.closed", "=", false]),
    tabs.length ? findRuns(["ticket_id.identifier", "IN", tabs]) : [],
  ]);
  return byTicket([...open, ...tabbed]);
}

/** What a round tells of a run that has ended: enough to see whether a ticket read before has it so.
 *  Its error log may come after its end.
 *  @typedef {{ uuid: string, state: string, closed: boolean | null, ended_at: string | null,
 *   error_bytes: number | null }} Ended */

/** The ended ones of changed runs, by the uuid of their ticket. @param {any[]} rows
 *  @returns {Map<string, Ended[]>} */
function endedOf(rows) {
  /** @type {Map<string, Ended[]>} */
  const found = new Map();
  for (const r of rows) {
    const ticket = r.ticket_id?.id;
    if (!ticket || !r.state || isActiveRun(r)) continue;
    const { uuid, state, closed, ended_at, error_bytes } = toRun(r);
    const ended = { uuid, state, closed, ended_at, error_bytes };
    found.set(ticket, [...(found.get(ticket) ?? []), ended]);
  }
  return found;
}

/** When a ticket and when a run last changed, in any state: the point to ask from.
 *  @typedef {{ tickets: number, runs: number }} Since Unix seconds, the server's */
/** @returns {Promise<Since>} */
export async function newestChange() {
  const [tickets, runs] = await Promise.all([
    lastChange(...TICKET),
    lastChange("bb_run", "ticket"),
  ]);
  return { tickets, runs };
}

/**
 * The tickets that changed since then, closed ones too, and those with a changed run (a run does not
 * move its ticket's time), as listOpen gives them, with their active runs. The changed runs are asked
 * for in any state, since that is how an end is noticed; the ended ones are named by ticket.
 * @param {Since} since @param {import("../core/changes.js").Uuids | null} [named] the tickets and runs
 *   to read instead @returns {Promise<{ tickets: import("./model.js").Ticket[],
 *   ended: Map<string, Ended[]>, newest: Since }>}
 */
export async function changedTickets(since, named = null) {
  const [tickets, runs] = await Promise.all([
    changedSince(...TICKET, since.tickets, { named: named && (named.tickets ?? []) }),
    changedSince("bb_run", "ticket", since.runs, {
      fields: ["ticket_id", "state", "closed", "closed_date", "error_log_bytes"],
      named: named && (named.runs ?? []),
    }),
  ]);
  const newest = { tickets: tickets.newest, runs: runs.newest };
  const ids = new Set([...tickets.rows.map((t) => t.id), ...runs.rows.map((r) => r.ticket_id?.id)]);
  ids.delete(undefined);
  const [rows, its] = await Promise.all([
    inParts([...ids], (part) =>
      search(...TICKET, {
        filter: [["id", "IN", part]],
        include: LIST_INCLUDE,
        fields: LIST_FIELDS,
        limit: 50,
      }),
    ),
    inParts([...ids], (part) => findRuns(["ticket_id.id", "IN", part])),
  ]);
  const runsOf = byTicket(its);
  return {
    tickets: rows.map((t) => ({ ...toTicket(t), runs: runsOf.get(t.id) ?? [] })),
    ended: endedOf(runs.rows),
    newest,
  };
}

/** The comments of a ticket written or edited since then, every one with its body.
 *  @param {string} ticket its uuid @param {number} since Unix seconds */
export async function changedComments(ticket, since) {
  const { rows } = await changedSince("bb_comment", "bb_comment", since, {
    filter: [["ticket_id.id", "=", ticket]],
    fields: [...COMMENT_META, "body"],
  });
  return rows.map(toComment);
}

/**
 * One ticket with comments, runs, terms, runner and reviewers. The comments are read apart: the
 * others in full, the plan, spec and summary comments as metadata, then the body of the newest
 * of each; an older one has none until commentBody reads it.
 * @param {string} idOrUuid identifier or UUID
 * @param {boolean} [byUuid] it is a UUID (default: it looks like one)
 */
export async function readTicket(idOrUuid, byUuid = UUID.test(idOrUuid)) {
  const ofTicket = /** @type {[string, string, string]} */ ([
    byUuid ? "ticket_id.id" : "ticket_id.identifier",
    "=",
    idOrUuid,
  ]);
  const comments = (
    /** @type {import("../core/api.js").Condition[]} */ filter,
    /** @type {string[]} */ fields,
  ) =>
    search("bb_comment", "bb_comment", {
      filter: [ofTicket, ...filter],
      fields: { [COMMENT]: fields },
      sort: "id",
      limit: 50,
      all: true,
    });
  // NOT IN never matches a comment with no type (SQL NULL), so those are read on their own.
  const [t, others, untyped, folded] = await Promise.all([
    byUuid
      ? read(...TICKET, idOrUuid, DETAIL_INCLUDE)
      : search(...TICKET, {
          filter: [["identifier", "=", idOrUuid]],
          include: DETAIL_INCLUDE,
          limit: 1,
        }).then((rows) => rows[0]),
    comments([["bb_comment_type", "NOT IN", FOLDED]], [...COMMENT_META, "body"]),
    comments([["bb_comment_type", "IS NULL"]], [...COMMENT_META, "body"]),
    comments([["bb_comment_type", "IN", FOLDED]], COMMENT_META),
  ]);
  if (!t) throw new Error(`Ticket ${idOrUuid} does not exist or is not readable.`);
  const newest = FOLDED.map((type) =>
    folded
      .filter((c) => c.created && c.bb_comment_type === type)
      // Ascending and last, as toDetail and its consumers read "newest": a tie is the later entry.
      .sort((a, b) => String(a.created).localeCompare(String(b.created)))
      .at(-1),
  ).filter((c) => c !== undefined);
  const bodies = newest.length
    ? await search("bb_comment", "bb_comment", {
        filter: [["id", "IN", newest.map((c) => c.id)]],
        fields: { [COMMENT]: ["body"] },
        limit: newest.length,
      })
    : [];
  const body = new Map(bodies.map((c) => [c.id, c]));
  return toDetail({
    ...t,
    comments: [...others, ...untyped, ...folded.map((c) => ({ ...c, ...body.get(c.id) }))],
  });
}

/** What a related ticket shows. */
const RELATED_FIELDS = { "bb_ticket--bb_ticket": ["identifier", "title", "state"] };

/** The tickets a ticket blocks, in any state: those that name it as a blocker.
 *  @param {string} uuid @returns {Promise<import("./model.js").Related[]>} */
export async function readBlocks(uuid) {
  const rows = await search(...TICKET, {
    filter: [["blocked_by.id", "=", uuid]],
    fields: RELATED_FIELDS,
    sort: "created",
    limit: 50,
    all: true,
  });
  return rows.map(toRelated);
}

/** The body of one comment, read when the panel opens an older plan, spec or summary. @param {string} id */
export async function commentBody(id) {
  const [c] = await search("bb_comment", "bb_comment", {
    filter: [["id", "=", id]],
    fields: { [COMMENT]: ["body"] },
    limit: 1,
  });
  if (!c) throw new Error("This comment is not readable.");
  return toComment(c).body;
}

/**
 * Identifier or title words, within the given projects; every readable one without them.
 * @param {string} query @param {string[]} [projects] project uuids
 */
export async function searchTickets(query, projects = []) {
  const q = query.trim();
  /** @type {import("../core/api.js").Condition[]} */
  const scope = projects.length ? [["project_id.id", "IN", projects]] : [];
  const [byId, byTitle] = await Promise.all([
    search(...TICKET, {
      filter: [...scope, ["identifier", "STARTS_WITH", q.toUpperCase()]],
      limit: 10,
    }),
    search(...TICKET, {
      filter: [...scope, ["title", "CONTAINS", q]],
      sort: "-changed",
      limit: 10,
    }),
  ]);
  const seen = new Set();
  return [...byId, ...byTitle]
    .filter((t) => !seen.has(t.id) && seen.add(t.id))
    .slice(0, 10)
    .map((t) => ({ identifier: t.identifier, title: t.title, state: t.state, closed: t.closed }));
}

/** The project's runners with their machine and load. @param {string} project */
export async function listRunners(project) {
  const rows = await search("bb_conductor", "bb_conductor", {
    filter: [["project_id.id", "=", project]],
    include: ["machine"],
    limit: 50,
  });
  return rows.map((c) => ({
    uuid: c.id,
    name: c.label ?? c.conductor_name ?? c.id,
    machine: nameOf(c.machine),
    online: isOnline(c, Date.now()),
    load: c.node_load_label ?? null,
  }));
}

/** The workflow of a ticket of the project, null when it has none. @param {string} project */
export async function projectWorkflow(project) {
  const [t] = await search(...TICKET, {
    filter: [["project_id.id", "=", project]],
    fields: { "bb_ticket--bb_ticket": ["workflow"] },
    limit: 1,
  });
  return t?.workflow ?? null;
}

/** The project of a ticket by identifier, null when not readable. @param {string} identifier */
export async function ticketProject(identifier) {
  const [t] = await search(...TICKET, {
    filter: [["identifier", "=", identifier]],
    fields: { "bb_ticket--bb_ticket": ["project_id"] },
    limit: 1,
  });
  return t?.project_id?.id ?? null;
}

/**
 * Tickets matching a list's server query (core/api.js query: filter, sort, include, paging).
 * @param {import("../core/api.js").Query} query
 */
export async function query(query) {
  return (await search(...TICKET, { include: LIST_INCLUDE, fields: LIST_FIELDS, ...query })).map(
    toTicket,
  );
}

/**
 * The signed-in user: name to show (the display name, else the account name) and names, both
 * of them, since the tickets' assignee may show either. Null when unknown or unreadable.
 */
export async function currentUser() {
  try {
    const uuid = await me();
    if (!uuid) return null;
    const u = await read("user", "user", uuid);
    const names = [...new Set([u?.display_name, u?.name].filter(Boolean).map(String))];
    return names.length ? { uuid, name: names[0], names } : null;
  } catch {
    return null;
  }
}

/**
 * The labels and ticket types of a workspace, every page: names sorted for the menus, and each
 * term's uuid to its name for tickets the server sent without them.
 * @param {string} workspace a workspace uuid
 * @returns {Promise<{ labels: string[], types: string[], names: Record<string, string> }>}
 */
export async function listCatalog(workspace) {
  /** @param {string} bundle */
  const terms = async (bundle) =>
    (
      await search("bb_term", bundle, {
        filter: [["workspace_id.id", "=", workspace]],
        limit: 50,
        all: true,
      })
    )
      .map((t) => ({ uuid: t.id, name: nameOf(t) }))
      .filter((t) => t.name);
  const [labels, types] = await Promise.all([terms("label"), terms("type")]);
  const sorted = (/** @type {any[]} */ v) => [...new Set(v.map((t) => String(t.name)))].sort();
  return {
    labels: sorted(labels),
    types: sorted(types),
    names: Object.fromEntries([...labels, ...types].map((t) => [t.uuid, String(t.name)])),
  };
}
