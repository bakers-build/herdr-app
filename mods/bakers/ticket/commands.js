// ticket/commands: every write to a ticket, and the only place that sends one.
// Forms (ticket/form) chain these as steps; menus reach the at-once ones through
// the action registry (ticket/register.js).
import { call } from "../core/cli.js";
import { refresh } from "./store.js";

// `what` (optional, last) names a failed write in its error: each caller's own words (WHAT).

/** A new comment of a type (comments are create-only). @param {string} ticket @param {string} type @param {string} body @param {string} [what] */
export const publish = (ticket, type, body, what) =>
  call("bakers_comment_create", { ticket, type, body }, what);
/** @param {string} ticket @param {string} body @param {string} [what] */
export const comment = (ticket, body, what) => publish(ticket, "comment", body, what);
/** Replaces the description whole (no revision check in the API). @param {string} ticket @param {string} description */
export const describe = (ticket, description) =>
  call("bakers_ticket_update", { ticket, description });
/** @param {string} ticket @param {{ title: string, description: string }} fields */
export const edit = (ticket, fields) => call("bakers_ticket_update", { ticket, ...fields });
/** @param {string} ticket @param {string} state @param {string} [what] */
export const transition = (ticket, state, what) =>
  call("bakers_ticket_transition", { ticket, state }, what);
/** @param {string} ticket @param {boolean} frozen @param {string} [what] */
export const setFrozen = (ticket, frozen, what) =>
  call("bakers_ticket_update", { ticket, frozen }, what);
/** @param {string} ticket @param {string} reason @param {string} [what] */
export const cancelRun = (ticket, reason, what) =>
  call("bakers_run_cancel", { ticket, reason }, what);
/** @param {string} ticket @param {string} conductor */
export const setConductor = (ticket, conductor) =>
  call("bakers_ticket_update", { ticket, conductor });
/** @param {Record<string, unknown>} fields @param {string} [what] */
export const create = (fields, what) => call("bakers_ticket_create", fields, what);
/** A question answered: the label Question off and the ticket unfrozen, in one update. @param {string} ticket @param {string} [what] */
export const answered = (ticket, what) =>
  call("bakers_ticket_update", { ticket, labels_remove: ["Question"], frozen: false }, what);

/**
 * An answer: the comment, then answered. A refused comment sends no update; a failed update
 * after the posted comment rejects, and nothing is retried.
 * @param {string} ticket @param {string} body @param {{ comment?: string, update?: string }} [what]
 */
export async function answer(ticket, body, what) {
  await comment(ticket, body, what?.comment);
  await answered(ticket, what?.update);
}

/** Each caller's words for a failed write, as it showed them before (the tool names it sent then). */
export const WHAT = {
  bakery: {
    transition: "tool_api__bakers_ticket_transition",
    approvePlan: "approve plan",
    setFrozen: "tool_api__bakers_ticket_update",
    cancelRun: "tool_api__bakers_run_cancel",
    create: "tool_api__bakers_ticket_create",
    answer: { comment: "answer", update: "unfreeze" },
  },
  asks: {
    approvePlan: "tool_api__bakers_ticket_transition",
    answer: {
      comment: "tool_api__bakers_comment_create",
      update: "tool_api__bakers_ticket_update",
    },
  },
};

/** Type or Recipe, saved at once. @param {string} ticket @param {{ type?: string, recipe?: string }} fields */
export async function classify(ticket, fields) {
  await call("bakers_ticket_classify", { ticket, ...fields });
  await refresh();
}

/** Labels added or removed at once. @param {string} ticket @param {{ labels_add?: string[], labels_remove?: string[] }} fields */
export async function labels(ticket, fields) {
  await call("bakers_ticket_update", { ticket, ...fields });
  await refresh();
}
