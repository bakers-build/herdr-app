// ticket/presenter/stats: what a project's overview asks of its tickets (the registry's project.stats).
import { needsYou } from "../needs.js";
import { getStore } from "../store.js";

/** What holds other tickets, and is no work of its own. */
const EPIC = "epic";

/** The project's open tickets, its epics left out. @param {string} project */
export const openCount = (project) =>
  getStore()
    .records()
    .filter((/** @type {any} */ r) => r.project === project && !r.closed && r.type !== EPIC).length;

/** The strongest dot of several tickets: one whose agent waits before one whose run goes on.
 *  @param {string[]} uuids @returns {import("../../core/side.js").RowDot | null} */
export function strongestDot(uuids) {
  /** @type {any[]} */
  const records = getStore().records();
  const these = records.filter((r) => uuids.includes(r.uuid));
  const waits = these.map((r) => needsYou(r.id, r.uuid)).find(Boolean);
  if (waits) return { state: "attention", title: waits.text };
  return these.some((r) => r.run) ? { state: "running", title: "Run running" } : null;
}
