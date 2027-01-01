// ticket/model: the shape of a ticket and how JSON:API entities (core/jsonapi.js normalized)
// become one. Plain objects, typed with JSDoc; no calls, no drawing.
import { isOnline } from "../core/liveness.js";

/**
 * @typedef {{ uuid: string, state: string, agent: string | null, number: number | null, step: string | null,
 *   started_at: string | null, ended_at: string | null, closed: boolean,
 *   owner: string | null, executor: string | null, folder: string | null, runtime: string | null,
 *   runner: string | null, machine: string | null }} Run
 *   number: the one Herdr shows of a live run (bakers.run);
 *   step: the ticket's state it began in
 *   owner: the uuid of its runner's owner; null when not read or not readable
 *   executor: the plugin that holds its terminal; null when unknown, and in the lists, which do not read it
 *   folder: its worktree, kept after it ended; runtime: where its agent worked; runner and machine: their
 *   uuids. The lists read of these only the runner
 * @typedef {{ id: string, type: string, author: string, created: string, body: string,
 *   loaded: boolean }} Comment
 * @typedef {{ id: string, identifier: string, title: string, state: string | null, labels: string[],
 *   frozen: boolean, frozen_at: string | null, closed: boolean, closed_date: string | null,
 *   changed: string | null, assignee: string | null, claim_machine: string | null,
 *   runner: string | null, project: string | null, type: string | null, runs: Run[],
 *   blockers: string[],
 *   unnamed?: { labels: string[], type: string | null } }} Ticket
 *   runs: in the lists the active ones only, in a ticket read on its own every one
 *   unnamed: the uuids of label and type terms the server related without their names (it
 *   leaves out of `included` what the reader may not view); the catalog names them (named)
 * @typedef {Ticket & { workflow: string | null, description: string, branch_name: string | null,
 *   links: any[], recipe: string | null, parent: string | null, parentTitle: string | null,
 *   parentType: string | null,
 *   reviewers: string[], runnerInfo: any, comments: Comment[],
 *   priority: number | null, time_estimate: number | null, origin: string | null,
 *   base_branch: string | null }} TicketDetail
 *   priority: 1 High, 2 Medium, 3 Low; time_estimate: seconds; origin: where the ticket came from
 */

/** A term's or a user's name. @param {any} e */
export const nameOf = (e) => e?.name ?? e?.display_name ?? e?.label ?? null;

/** @param {any} r a bb_run */
export const toRun = (r) => ({
  uuid: r.id,
  state: r.state,
  agent: r.agent ?? r.harness ?? null,
  number: r.drupal_internal__id ?? null,
  step: r.state_at_start ?? null,
  started_at: r.started_at ?? null,
  ended_at: r.closed_date ?? null,
  closed: Boolean(r.closed),
  owner: r.conductor_id?.owner_user_id?.id ?? null,
  executor: r.executor ?? null,
  folder: r.worktree_path || null,
  runtime: r.runtime ?? null,
  runner: r.conductor_id?.id ?? null,
  machine: r.conductor_id?.machine?.id ?? null,
});

/** @param {any} c a bb_comment */
export const toComment = (c) => ({
  id: c.id,
  type: c.bb_comment_type ?? "comment",
  author: c.author_name ?? "",
  created: c.created,
  body: c.body ?? "",
  // A comment read without its body (an older plan, spec or summary) waits for commentBody.
  loaded: "body" in c,
});

/** A related term the document carries only as a reference. @param {any} e */
const bare = (e) => e?.id != null && nameOf(e) === null;

/** A bb_ticket as the list needs it. @param {any} t */
export function toTicket(t) {
  const labels = (t.labels ?? []).filter(bare).map((/** @type {any} */ e) => e.id);
  const type = bare(t.ticket_type) ? t.ticket_type.id : null;
  return {
    id: t.id,
    identifier: t.identifier,
    title: t.title,
    state: t.state,
    labels: (t.labels ?? []).map(nameOf).filter(Boolean),
    frozen: Boolean(t.frozen),
    frozen_at: t.frozen_at ?? null,
    closed: Boolean(t.closed),
    closed_date: t.closed_date ?? null,
    changed: t.changed ?? null,
    assignee: t.assignee_name ?? null,
    type: nameOf(t.ticket_type),
    claim_machine: t.claim_machine ?? null,
    runner: t.conductor_id?.id ?? null,
    project: t.project_id?.id ?? null,
    blockers: (t.blocked_by ?? []).map((/** @type {any} */ b) => b?.id).filter(Boolean),
    runs: (t.runs ?? []).filter((/** @type {any} */ r) => r.state).map(toRun),
    ...(labels.length || type ? { unnamed: { labels, type } } : {}),
  };
}

/**
 * The ticket with the names of its unnamed terms, as far as the catalog knows them.
 * @template {Ticket} T @param {T} t @param {Record<string, string> | undefined} names uuid -> name
 * @returns {T}
 */
export function named(t, names) {
  if (!t?.unnamed || !names) return t;
  const found = t.unnamed.labels.map((id) => names[id]).filter(Boolean);
  return {
    ...t,
    labels: [...new Set([...t.labels, ...found])],
    type: t.type ?? (t.unnamed.type ? (names[t.unnamed.type] ?? null) : null),
  };
}

/** A user as the inspector shows and picks it: uuid and the display name, else the account name. @param {any} u */
const userRef = (u) => ({ uuid: u.id, name: u.display_name ?? u.name ?? u.id });

/** A bb_ticket with its includes, as the panel needs it. @param {any} t */
export function toDetail(t) {
  const c = t.conductor_id;
  return {
    ...toTicket(t),
    workflow: t.workflow ?? null,
    description: t.description ?? "",
    branch_name: t.branch_name ?? null,
    base_branch: t.base_branch ?? null,
    priority: t.priority ?? null,
    time_estimate: t.time_estimate ?? null,
    origin: t.origin ?? null,
    links: t.links ?? [],
    recipe: nameOf(t.recipe),
    parent: t.parent_id?.identifier ?? null,
    parentTitle: t.parent_id?.title ?? null,
    parentType: nameOf(t.parent_id?.ticket_type),
    reviewers: (t.reviewers ?? []).map(nameOf).filter(Boolean),
    assigneeUser: t.assignee_user_id?.id ? userRef(t.assignee_user_id) : null,
    reviewerUsers: (t.reviewers ?? []).filter((/** @type {any} */ u) => u?.id).map(userRef),
    blockedBy: (t.blocked_by ?? [])
      .filter((/** @type {any} */ b) => b?.id)
      .map((/** @type {any} */ b) => ({
        uuid: b.id,
        identifier: b.identifier ?? null,
        title: b.title ?? null,
      })),
    time_logged: t.time_logged ?? null,
    runnerInfo: c?.type
      ? {
          label: c.label ?? null,
          // a runner the reader may not see comes without its fields
          online: c.status == null ? null : isOnline(c, Date.now()),
          load: c.node_load_label ?? null,
          machine: nameOf(c.machine),
        }
      : null,
    comments: (t.comments ?? [])
      .filter((/** @type {any} */ x) => x.created)
      .map(toComment)
      .sort((/** @type {any} */ a, /** @type {any} */ b) =>
        String(a.created).localeCompare(String(b.created)),
      ),
  };
}
