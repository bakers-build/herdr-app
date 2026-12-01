// bk/repository: what Bakery reads of bakers, through JSON:API (bk/api.js, with the developer's own sign-in), and
// the only place that reads. The queries follow the bakers mod's ticket/repository.js; what comes back has the shape
// the bakers tools gave before (bakers_ticket_read, bakers_comment_read), so the views did not change.
import { search } from "./api.js";

/** @type {[string, string]} */
const TICKET = ["bb_ticket", "bb_ticket"];
const ALL_LIMIT = 100;
/** What the Tickets list shows of a ticket, its project and its open runs. */
const LIST_FIELDS = {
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
const RUN_FIELDS = {
  "bb_run--bb_run": ["state", "agent", "started_at", "drupal_internal__id", "ticket_id"],
};
/** What the ticket page and "Open in bakers" show of one ticket. */
const DETAIL_FIELDS = {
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
const COMMENT_FIELDS = {
  "bb_comment--bb_comment": ["bb_comment_type", "body", "created", "author_name"],
};

/**
 * The open tickets with project, labels and type. "mine": those on the conductors the user owns, every page; else
 * the newest 100 of every open ticket.
 * @param {boolean} mine @param {string | null} owner the user's UUID (without one, "mine" is every open ticket)
 */
export function openTickets(mine, owner) {
  return search(...TICKET, {
    filter: [
      ["closed", "=", false],
      ...(mine && owner
        ? [/** @type {[string, string, string]} */ (["conductor_id.owner_user_id.id", "=", owner])]
        : []),
    ],
    include: ["project_id", "labels", "ticket_type"],
    fields: LIST_FIELDS,
    sort: "-changed",
    limit: mine ? 50 : ALL_LIMIT,
    all: mine,
  });
}

/** The open runs of those tickets (by identifier), or of every open ticket. @param {string[] | null} identifiers */
export function openRuns(identifiers) {
  if (identifiers && !identifiers.length) return Promise.resolve([]);
  return search("bb_run", "bb_run", {
    filter: [
      ...(identifiers
        ? [/** @type {[string, string, string[]]} */ (["ticket_id.identifier", "IN", identifiers])]
        : []),
      ["closed", "=", false],
    ],
    fields: RUN_FIELDS,
    limit: 50,
    all: true,
  });
}

/**
 * One ticket by identifier, as bakers_ticket_read gave it: type and recipe by name, the assignee as { name }.
 * @param {string} identifier
 */
export async function ticket(identifier) {
  const [t] = await search(...TICKET, {
    filter: [["identifier", "=", identifier]],
    include: ["ticket_type", "recipe"],
    fields: DETAIL_FIELDS,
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
 * The newest comments of a ticket, oldest first: per type when types are given (bakers_comment_read's "newest").
 * @param {string} identifier @param {string[]} types @param {number} newest
 */
export async function comments(identifier, types, newest) {
  const ofTicket = /** @type {[string, string, string]} */ ([
    "ticket_id.identifier",
    "=",
    identifier,
  ]);
  const read = (/** @type {string[]} */ ofTypes) =>
    search("bb_comment", "bb_comment", {
      filter: [
        ofTicket,
        ...(ofTypes.length
          ? [/** @type {[string, string, string[]]} */ (["bb_comment_type", "IN", ofTypes])]
          : []),
      ],
      fields: COMMENT_FIELDS,
      sort: "-created",
      limit: newest,
    });
  const rows = (await Promise.all(types.length ? types.map((t) => read([t])) : [read([])])).flat();
  return rows
    .map((c) => ({
      id: c.id,
      type: c.bb_comment_type ?? "comment",
      body: c.body ?? "",
      created: c.created,
      author: c.author_name ?? "",
    }))
    .sort((a, b) => String(a.created).localeCompare(String(b.created)));
}
