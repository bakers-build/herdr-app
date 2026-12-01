// ticket/repository: reading tickets and what belongs to them through JSON:API
// (core/api.js), the only place in the module that reads. Returns model objects.
import { me, read, search } from "../core/api.js";
import { nameOf, toComment, toDetail, toRun, toTicket } from "./model.js";

export { me } from "../core/api.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** @type {[string, string]} */
const TICKET = ["bb_ticket", "bb_ticket"];
const LIST_INCLUDE = ["labels", "ticket_type"];
/** What the list rows and the store read of a ticket, a run and a plan comment. */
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
    "changed",
    "assignee_name",
    "ticket_type",
    "claim_machine",
    "conductor_id",
  ],
};
const RUN_FIELDS = {
  "bb_run--bb_run": ["state", "agent", "harness", "started_at", "closed", "ticket_id"],
};
const PLAN_FIELDS = { "bb_comment--bb_comment": ["created", "ticket_id"] };
/** The comments the panel folds: its newest of each is read with its body, older ones when opened. */
const FOLDED = ["plan", "spec", "summary"];
const COMMENT = "bb_comment--bb_comment";
const COMMENT_META = ["bb_comment_type", "author_name", "created"];
const DETAIL_INCLUDE = [
  "runs",
  "labels",
  "ticket_type",
  "recipe",
  "conductor_id",
  "conductor_id.machine",
  "reviewers",
  "parent_id",
];

/**
 * The open tickets of a project, with labels and type (their runs: listRuns): the base of the open lists. The
 * tickets of open tabs come along, closed or not, so their tabs can follow the state.
 * @param {string} project @param {string[]} [tabs] identifiers read besides the open tickets (the selected one)
 */
export async function listOpen(project, tabs = []) {
  const inProject = /** @type {[string, string, string]} */ (["project_id.id", "=", project]);
  const [open, tabbed] = await Promise.all([
    search(...TICKET, {
      filter: [inProject, ["closed", "=", false]],
      include: LIST_INCLUDE,
      fields: LIST_FIELDS,
      sort: "-changed",
      limit: 50,
      all: true,
    }),
    tabs.length
      ? search(...TICKET, {
          filter: [inProject, ["identifier", "IN", tabs]],
          include: LIST_INCLUDE,
          fields: LIST_FIELDS,
          limit: 50,
        })
      : [],
  ]);
  const seen = new Set(open.map((t) => t.id));
  return [...open, ...tabbed.filter((t) => !seen.has(t.id))].map(toTicket);
}

/**
 * The runs of the project's open tickets and of the tickets of open tabs, all of them (the
 * newest start counts), by ticket uuid. A search of their own: reading them with the tickets
 * is by far the slowest part of the list.
 * @param {string} project @param {string[]} [tabs] identifiers, as for listOpen
 * @returns {Promise<Map<string, any[]>>}
 */
export async function listRuns(project, tabs = []) {
  const inProject = /** @type {[string, string, string]} */ ([
    "ticket_id.project_id.id",
    "=",
    project,
  ]);
  const find = (/** @type {import("../core/api.js").Query["filter"]} */ filter) =>
    search("bb_run", "bb_run", { filter, fields: RUN_FIELDS, sort: "id", limit: 50, all: true });
  const [open, tabbed] = await Promise.all([
    find([inProject, ["ticket_id.closed", "=", false]]),
    tabs.length ? find([inProject, ["ticket_id.identifier", "IN", tabs]]) : [],
  ]);
  /** @type {Map<string, any[]>} */
  const byTicket = new Map();
  const seen = new Set();
  for (const r of [...open, ...tabbed]) {
    const ticket = r.ticket_id?.id;
    if (!ticket || !r.state || seen.has(r.id)) continue;
    seen.add(r.id);
    byTicket.set(ticket, [...(byTicket.get(ticket) ?? []), toRun(r)]);
  }
  return byTicket;
}

/** Which open tickets of the project have a plan comment, and when the newest was written. @param {string} project */
export async function planComments(project) {
  const plans = await search("bb_comment", "bb_comment", {
    filter: [
      ["bb_comment_type", "=", "plan"],
      ["ticket_id.project_id.id", "=", project],
      ["ticket_id.closed", "=", false],
    ],
    fields: PLAN_FIELDS,
    sort: "id",
    limit: 50,
    all: true,
  });
  /** @type {Map<string, any[]>} */
  const byTicket = new Map();
  for (const c of plans) {
    const id = c.ticket_id?.id;
    if (id) byTicket.set(id, [...(byTicket.get(id) ?? []), { type: "plan", created: c.created }]);
  }
  return byTicket;
}

/**
 * One ticket with comments, runs, terms, conductor and reviewers. The comments are read apart: the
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

/** The ticket's activity, newest first. @param {string} identifier */
export async function listActivity(identifier) {
  const rows = await search("bb_activity", "bb_activity", {
    filter: [["ticket_id.identifier", "=", identifier]],
    include: ["actor"],
    sort: "-created",
    limit: 20,
  });
  return rows.map((a) => ({
    kind: a.kind,
    previous: a.previous_state ?? null,
    next: a.new_state ?? null,
    step: a.step ?? null,
    created: a.created,
    actor: nameOf(a.actor),
  }));
}

/** Identifier or title words, within the project. @param {string} query @param {string} project */
export async function searchTickets(query, project) {
  const q = query.trim();
  const inProject = /** @type {[string, string, string]} */ (["project_id.id", "=", project]);
  const [byId, byTitle] = await Promise.all([
    search(...TICKET, {
      filter: [inProject, ["identifier", "STARTS_WITH", q.toUpperCase()]],
      limit: 10,
    }),
    search(...TICKET, {
      filter: [inProject, ["title", "CONTAINS", q]],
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

/** The project's conductors with their machine and load. @param {string} project */
export async function listConductors(project) {
  const rows = await search("bb_conductor", "bb_conductor", {
    filter: [["project_id.id", "=", project]],
    include: ["machine"],
    limit: 50,
  });
  return rows.map((c) => ({
    uuid: c.id,
    name: c.label ?? c.conductor_name ?? c.id,
    machine: nameOf(c.machine),
    online: c.status === "online",
    load: c.node_load_label ?? null,
  }));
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
 * The labels and ticket types of the project's workspace, every page: names sorted for the
 * menus, and each term's uuid to its name for tickets the server sent without them.
 * @param {string} project
 * @returns {Promise<{ labels: string[], types: string[], names: Record<string, string> }>}
 */
export async function listCatalog(project) {
  const p = await read("bb_project", "bb_project", project, ["group_id"]);
  const workspace = p?.group_id?.workspace_id?.id;
  if (!workspace) throw new Error("The project's workspace could not be read.");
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

// --- The Bakery's reads (from bk/repository.js): what comes back has the shape the bakers tools
// gave before (bakers_ticket_read, bakers_comment_read), so the Bakery's views did not change. ---

const ALL_LIMIT = 100;
/** What the Tickets list shows of a ticket, its project and its open runs. */
const BAKERY_LIST_FIELDS = {
  "bb_ticket--bb_ticket": [
    "identifier",
    "title",
    "state",
    "labels",
    "frozen",
    "changed",
    "assignee_name",
    "ticket_type",
    "project_id",
    "claim_machine",
    "branch_name",
    "attention",
  ],
  "bb_project--bb_project": ["name", "key"],
};
const BAKERY_RUN_FIELDS = {
  "bb_run--bb_run": ["state", "agent", "started_at", "drupal_internal__id", "ticket_id"],
};
/** What the ticket page and "Open in bakers" show of one ticket. */
const BAKERY_DETAIL_FIELDS = {
  "bb_ticket--bb_ticket": [
    "identifier",
    "title",
    "state",
    "url",
    "description",
    "branch_name",
    "assignee_name",
    "ticket_type",
    "recipe",
  ],
};
const BAKERY_COMMENT_FIELDS = {
  "bb_comment--bb_comment": [
    "bb_comment_type",
    "body",
    "created",
    "author_name",
    "drupal_internal__id",
  ],
};

/**
 * The open tickets with project, labels and type. "mine": those on the conductors the user owns, every page; else
 * the newest 100 of every open ticket.
 * @param {boolean} mine @param {string | null} owner the user's UUID (without one, "mine" is every open ticket)
 */
export function bakeryTickets(mine, owner) {
  return search(...TICKET, {
    filter: [
      ["closed", "=", false],
      ...(mine && owner
        ? [/** @type {[string, string, string]} */ (["conductor_id.owner_user_id.id", "=", owner])]
        : []),
    ],
    include: ["project_id", "labels", "ticket_type"],
    fields: BAKERY_LIST_FIELDS,
    sort: "-changed",
    limit: mine ? 50 : ALL_LIMIT,
    all: mine,
  });
}

/**
 * The open runs on the tickets of the conductors the user owns (their UUID), or every open run: the request never
 * grows with the number of tickets.
 * @param {string | null} owner
 */
export function bakeryRuns(owner) {
  return search("bb_run", "bb_run", {
    filter: [
      ...(owner
        ? [
            /** @type {[string, string, string]} */ ([
              "ticket_id.conductor_id.owner_user_id.id",
              "=",
              owner,
            ]),
          ]
        : []),
      ["closed", "=", false],
    ],
    fields: BAKERY_RUN_FIELDS,
    limit: 50,
    all: true,
  });
}

/**
 * One ticket by identifier, as bakers_ticket_read gave it: type and recipe by name, the assignee as { name }.
 * @param {string} identifier
 */
export async function bakeryTicket(identifier) {
  const [t] = await search(...TICKET, {
    filter: [["identifier", "=", identifier]],
    include: ["ticket_type", "recipe"],
    fields: BAKERY_DETAIL_FIELDS,
    limit: 1,
  });
  if (!t) throw new Error(`Invalid input: Ticket ${identifier} does not exist or is not readable.`);
  return {
    identifier: t.identifier,
    title: t.title,
    state: t.state,
    url: t.url,
    description: t.description ?? null,
    branch_name: t.branch_name ?? null,
    type: t.ticket_type?.name ?? null,
    recipe: t.recipe?.name ?? null,
    assignee: t.assignee_name ? { name: t.assignee_name } : null,
  };
}

/**
 * The newest comments of a ticket, oldest first: per type when types are given (bakers_comment_read's "newest"). The
 * type "comment" is also the comments with no type (SQL NULL, which IN never matches), as in the bakers mod. A ticket
 * that is missing or not readable fails as the tool did; one without matching comments gives [].
 * @param {string} identifier @param {string[]} types @param {number} newest
 */
export async function bakeryComments(identifier, types, newest) {
  const ofTicket = /** @type {[string, string, string]} */ ([
    "ticket_id.identifier",
    "=",
    identifier,
  ]);
  const read = (/** @type {import("../core/api.js").Condition[]} */ ofType) =>
    search("bb_comment", "bb_comment", {
      filter: [ofTicket, ...ofType],
      fields: BAKERY_COMMENT_FIELDS,
      sort: "-created,-drupal_internal__id",
      limit: newest,
    });
  const readType = async (/** @type {string} */ t) =>
    (
      await Promise.all([
        read([["bb_comment_type", "IN", [t]]]),
        ...(t === "comment" ? [read([["bb_comment_type", "IS NULL"]])] : []),
      ])
    ).flat();
  const groups = await Promise.all(types.length ? types.map(readType) : [read([])]);
  const rows = groups.flatMap((g) => oldestFirst(g).slice(-newest));
  if (!rows.length) await bakeryTicket(identifier);
  return oldestFirst(rows).map((c) => ({
    id: c.id,
    type: c.bb_comment_type ?? "comment",
    body: c.body ?? "",
    created: c.created,
    author: c.author_name ?? "",
  }));
}

/** By creation time, then numeric id (the tool's `created ASC, id ASC`). @param {any[]} rows */
const oldestFirst = (rows) =>
  [...rows].sort(
    (a, b) =>
      String(a.created).localeCompare(String(b.created)) ||
      Number(a.drupal_internal__id ?? 0) - Number(b.drupal_internal__id ?? 0),
  );
