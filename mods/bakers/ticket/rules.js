// ticket/rules: what a ticket means, independent of how it is shown.
// Needs-you is derived (the bakers API has no such field):
//   frozen + label Question                 -> "Asked a question"
//   state plan + a plan comment + no run    -> "Plan ready for approval"
//   state review                            -> "Ready for review"
import { toMs } from "../core/format.js";

export const STATES = ["qualification", "plan", "working", "review"];
export const ALL_STATES = [...STATES, "done", "cancelled"];
export const CLOSING = ["done", "cancelled"];
/** The ticket types and recipes the panel offers (Type and Recipe menus, the Edit... dialog). */
export const TYPES = ["feature", "bug", "chore", "deployment", "verification"];
export const RECIPES = ["superpowers", "matt", "deploy-and-release", "verify"];

/** Why a closed ticket offers no change. */
export const CLOSED_REASON = "A closed ticket cannot be changed any more.";

/** Why an inspector field of a closed ticket offers no change. */
export const CLOSED_FIELD_REASON = "A closed ticket can no longer be edited.";

/** The fields the server still accepts on a done or cancelled ticket. */
const EDITABLE_CLOSED = ["time_estimate", "origin"];

/**
 * Whether the inspector offers a change of the field: null when it does, else why not. An open
 * ticket: every field; a closed one: only Estimate and Origin, and only once it is done or
 * cancelled, as the server takes them (bakers_ticket_update).
 * @param {any} ticket @param {string} field @returns {string | null}
 */
export function fieldEditable(ticket, field) {
  if (!isClosed(ticket)) return null;
  return CLOSING.includes(ticket?.state) && EDITABLE_CLOSED.includes(field)
    ? null
    : CLOSED_FIELD_REASON;
}

/** @param {any} t */
export const isClosed = (t) => Boolean(t?.closed) || CLOSING.includes(t?.state);

/** @param {any} ticket @param {any[]} comments @param {any[]} runs @returns {string | null} */
export function deriveWhy(ticket, comments, runs) {
  if (!ticket || isClosed(ticket)) return null;
  if (ticket.frozen && (ticket.labels ?? []).includes("Question")) return "Asked a question";
  if (
    ticket.state === "plan" &&
    (comments ?? []).some((c) => c.type === "plan") &&
    !(runs ?? []).some((r) => !r.closed)
  )
    return "Plan ready for approval";
  if (ticket.state === "review") return "Ready for review";
  return null;
}

/** When the reason to act began, in ms. @param {any} ticket @param {any[]} comments @param {any[]} runs @param {string | null} why */
export function since(ticket, comments, runs, why) {
  if (why === "Asked a question") return toMs(ticket.frozen_at);
  if (why === "Plan ready for approval") {
    const plans = (comments ?? []).filter((c) => c.type === "plan");
    return toMs(plans[plans.length - 1]?.created);
  }
  const started = (runs ?? []).map((r) => toMs(r.started_at)).filter((v) => v != null);
  return started.length ? Math.max(...started) : null;
}

/** The run that is going on, if any: the newest open one, so every read order agrees. @param {any[]} runs */
export const activeRun = (runs) =>
  (runs ?? [])
    .filter((r) => !r.closed)
    .reduce(
      (best, r) => (best && (toMs(r.started_at) ?? 0) <= (toMs(best.started_at) ?? 0) ? best : r),
      null,
    );

/** Whose runners the active runs are on: each owner's uuid once, unknown owners left out.
 *  @param {any[]} runs @returns {string[]} */
export const runOwners = (runs) => [
  ...new Set(
    (runs ?? [])
      .filter((r) => !r.closed)
      .map((r) => r.owner)
      .filter(Boolean),
  ),
];

/**
 * Whether a ticket has an active run on a runner of the user (My runs). Without a known user, or
 * a run whose runner's owner could not be read, it has none.
 * @param {any} record a list record (store.row) @param {{ uuid?: string } | null} user
 */
export const onMyRunner = (record, user) =>
  Boolean(user?.uuid) && (record?.runOwners ?? []).includes(user?.uuid);

/**
 * Whether a ticket waits for its runner to run: open, not frozen, on a runner, without an active
 * run, not waiting for you (a question, a plan to approve, a review) and without an open blocker.
 * @param {any} row a list record (store.row) @param {(uuid: string) => boolean} isOpen whether a
 *   ticket is among the open ones
 */
export const waitsForRunner = (row, isOpen) =>
  Boolean(row?.runner) &&
  !row.closed &&
  !row.frozen &&
  !row.run &&
  !row.why &&
  !(row.blockers ?? []).some(isOpen);

/** The agent's latest question. @param {any[]} comments */
export function question(comments) {
  const list = comments ?? [];
  return [...list].reverse().find((c) => c.type === "question") ?? list[list.length - 1] ?? null;
}

/** The size limits of the panel's editable sections, in UTF-8 bytes of the text sent. */
export const SECTION_LIMITS = { description: 6144, acceptance: 3072, summary: 3072 };

/** The newest comment of a type (comments are oldest first), or null. @param {any[] | undefined} comments @param {string} type */
export function newest(comments, type) {
  return [...(comments ?? [])].reverse().find((c) => c.type === type) ?? null;
}

/** The fingerprint the edit form compares to warn about changes made meanwhile. @param {any} tk */
export const stamp = (tk) =>
  JSON.stringify([tk?.revision ?? tk?.changed ?? null, tk?.title ?? "", tk?.description ?? ""]);

/**
 * An inspector field's value as the server has it, in a form to compare: a uuid, name, identifier
 * or number, null when unset; a sorted list for the fields that hold several.
 * @param {any} tk a ticket detail @param {string} field
 * @returns {string | number | string[] | null}
 */
export function fieldValue(tk, field) {
  const one = (/** @type {unknown} */ v) =>
    v == null || v === "" || v === 0 ? null : /** @type {string | number} */ (v);
  const list = (/** @type {any[] | undefined} */ v) => [...(v ?? [])].map(String).sort();
  switch (field) {
    case "assignee_user_id":
      return one(tk?.assigneeUser?.uuid);
    case "reviewers":
      return list(tk?.reviewerUsers?.map((/** @type {any} */ u) => u.uuid));
    case "conductor_id":
      return one(tk?.runner);
    case "priority":
      return one(tk?.priority);
    case "ticket_type":
      return one(tk?.type);
    case "recipe":
      return one(tk?.recipe);
    case "labels":
      return list(tk?.labels);
    case "parent_id":
      return one(tk?.parent);
    case "blocked_by":
      return list(tk?.blockedBy?.map((/** @type {any} */ b) => b.identifier ?? b.uuid));
    case "time_estimate":
      return one(tk?.time_estimate);
    case "origin":
      return one(tk?.origin);
    default:
      return null;
  }
}
