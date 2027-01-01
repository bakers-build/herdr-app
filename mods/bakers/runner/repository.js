// runner/repository: reading the runners and their active runs through JSON:API (bb_conductor,
// bb_run). No sparse fieldset for the runners: an unknown field name would refuse the whole read.
import { me, read, search } from "../core/api.js";
import { ACTIVE_RUN_STATES } from "../run/model.js";
import { toRunner } from "./model.js";

/** @type {[string, string]} */
const RUNNER = ["bb_conductor", "bb_conductor"];
const INCLUDE = ["machine", "project_id", "owner_user_id"];

/** Every runner the user sees. */
export async function listRunners() {
  const rows = await search(...RUNNER, { include: INCLUDE, sort: "id", limit: 50, all: true });
  return rows.map(toRunner);
}

/** One runner as the server has it now. @param {string} uuid */
export const readRunner = async (uuid) => toRunner(await read(...RUNNER, uuid, INCLUDE));

/**
 * The runs a runner holds (claimed or running), with their ticket's identifier.
 * @param {string} runner its uuid @returns {Promise<{ ticket: string, number: number | null }[]>}
 */
export async function activeRuns(runner) {
  const rows = await search("bb_run", "ticket", {
    filter: [
      ["conductor_id.id", "=", runner],
      ["state", "IN", ACTIVE_RUN_STATES],
    ],
    include: ["ticket_id"],
    sort: "id",
    limit: 50,
    all: true,
  });
  return rows.map((r) => ({
    ticket: r.ticket_id?.identifier ?? "a ticket you cannot see",
    number: r.drupal_internal__id ?? null,
  }));
}

/** The signed-in user's uuid; null when it could not be read. @returns {Promise<{ uuid: string } | null>} */
export async function currentUser() {
  const uuid = await me();
  return uuid ? { uuid } : null;
}
