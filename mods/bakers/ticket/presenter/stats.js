// ticket/presenter/stats: what a project's overview asks of its tickets (the registry's project.stats).
import { strongest } from "../../run/state.js";
import { EPIC } from "../rules.js";
import { getStore } from "../store.js";
import { ticketDot, ticketStatus } from "./dot.js";

/** The project's open tickets, its epics left out. @param {string} project */
export const openCount = (project) =>
  getStore()
    .records()
    .filter((/** @type {any} */ r) => r.project === project && !r.closed && r.type !== EPIC).length;

/** The dot of the most urgent one of several tickets.
 *  @param {string[]} uuids @returns {import("../../core/side.js").RowDot | null} */
export function strongestDot(uuids) {
  /** @type {any[]} */
  const records = getStore().records();
  const these = records.filter((r) => uuids.includes(r.uuid));
  const now = Date.now();
  const statuses = these.map((r) => ticketStatus(r, now));
  const most = strongest(statuses);
  return most && ticketDot(these[statuses.indexOf(most)], now);
}
