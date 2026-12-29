// ticket/commands: every write to a ticket, and the only place that sends one.
// Forms (ticket/form) chain these as steps; menus reach the at-once ones through
// the action registry (ticket/register.js).
import { call } from "../core/cli.js";
import { requestTicket } from "./store.js";

/** A new comment of a type (comments are create-only). @param {string} ticket @param {string} type @param {string} body */
export const publish = (ticket, type, body) =>
  call("bakers_comment_publish", { ticket, type, body });
/** @param {string} ticket @param {string} body */
export const comment = (ticket, body) => publish(ticket, "comment", body);
/** Replaces the description whole (no revision check in the API). @param {string} ticket @param {string} description */
export const describe = (ticket, description) =>
  call("bakers_ticket_update", { ticket, description });
/** @param {string} ticket @param {{ title: string, description: string }} fields */
export const edit = (ticket, fields) => call("bakers_ticket_update", { ticket, ...fields });
/** Fields of bakers_ticket_update as the tool takes them: estimate (seconds, 0 clears), parent
 *  (identifier, empty clears), assignee (uuid, empty clears), priority (0 clears), origin (empty
 *  clears), and the lists added to or removed from (reviewers, labels, blockers).
 *  @param {string} ticket @param {Record<string, unknown>} fields */
export const setFields = (ticket, fields) => call("bakers_ticket_update", { ticket, ...fields });
/** Type or recipe by name; the caller has the ticket read again. @param {string} ticket @param {{ type?: string, recipe?: string }} fields */
export const setTerms = (ticket, fields) => call("bakers_ticket_classify", { ticket, ...fields });
/** Ends the active runs, or the newest failed one; the runner starts one fresh run. @param {string} ticket @param {string} reason */
export const restartRuns = (ticket, reason) =>
  call("bakers_ticket_restart", { tickets: [ticket], reason });
/** @param {string} ticket @param {string} state */
export const transition = (ticket, state) => call("bakers_ticket_transition", { ticket, state });
/** @param {string} ticket @param {boolean} frozen */
export const setFrozen = (ticket, frozen) => call("bakers_ticket_update", { ticket, frozen });
/** @param {string} ticket @param {string} reason */
export const cancelRun = (ticket, reason) => call("bakers_run_cancel", { ticket, reason });
/** @param {string} ticket @param {string} runner */
export const setRunner = (ticket, runner) =>
  call("bakers_ticket_update", { ticket, conductor: runner });
/** @param {Record<string, unknown>} fields */
export const create = (fields) => call("bakers_ticket_create", fields);

/** Type or Recipe, saved at once. @param {string} ticket @param {{ type?: string, recipe?: string }} fields */
export async function classify(ticket, fields) {
  await call("bakers_ticket_classify", { ticket, ...fields });
  requestTicket(ticket);
}

/** Labels added or removed at once. @param {string} ticket @param {{ labels_add?: string[], labels_remove?: string[] }} fields */
export async function labels(ticket, fields) {
  await call("bakers_ticket_update", { ticket, ...fields });
  requestTicket(ticket);
}

/**
 * The people the inspector offers as assignee and reviewers: the members of the project's teams,
 * every page, once each, sorted by name. The web offers the members of the ticket's workspace,
 * which no API serves (ruling R11); the server still refuses one it does not allow. A read, but
 * through bakers tools, which live here.
 * @param {string} project @returns {Promise<{ uuid: string, name: string }[]>}
 */
export async function listMembers(project) {
  const p = /** @type {any} */ (await call("bakers_project_read", { project }));
  /** @type {Map<string, { uuid: string, name: string }>} */
  const out = new Map();
  for (const team of p?.teams ?? []) {
    /** @type {number | null} */
    let offset = 0;
    while (offset !== null) {
      const page = /** @type {any} */ (await call("bakers_team_members", { team, offset }));
      for (const m of page?.members ?? [])
        if (!out.has(m.uuid)) out.set(m.uuid, { uuid: m.uuid, name: m.full_name ?? m.name });
      offset = page?.next_offset ?? null;
    }
  }
  return [...out.values()].sort((a, b) => a.name.localeCompare(b.name));
}
