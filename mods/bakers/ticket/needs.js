// ticket/needs: the toast for a ticket that newly asks a question.
import { notify } from "herdr";
import { notification } from "./presenter/notification.js";
import { currentProjects } from "../project/state.js";

/**
 * Posts one toast per ticket newly asking a question and returns who asks now, among the
 * chosen projects' tickets (every project's when none is chosen), as the rail counts them. The
 * first call only records, so starting Herdr posts nothing.
 * @param {string[] | null} prev @param {any} store
 */
export function watchNeeds(prev, store) {
  const projects = currentProjects();
  const asking = store
    .records()
    .filter(
      (/** @type {any} */ r) =>
        r.why === "Asked a question" && (!projects.length || projects.includes(r.project)),
    )
    .map((/** @type {any} */ r) => r.id);
  if (prev === null) return asking;
  for (const id of asking) {
    if (prev.includes(id)) continue;
    notify(notification(id, store.cached?.(id)?.comments ?? []));
  }
  return asking;
}
