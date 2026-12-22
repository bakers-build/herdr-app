// ticket/needs: the toast for a ticket that newly asks a question.
import { notify } from "herdr";
import { notification } from "./presenter/notification.js";
import { currentProjects } from "../project/state.js";

/**
 * Posts one toast per ticket of the chosen projects (every project's when none is chosen) newly
 * asking a question. Returns who asks now in every project, so choosing another project later
 * posts nothing for a question already open. The first call only records, so starting Herdr posts
 * nothing.
 * @param {string[] | null} prev @param {any} store
 */
export function watchNeeds(prev, store) {
  const projects = currentProjects();
  const rows = store.records().filter((/** @type {any} */ r) => r.why === "Asked a question");
  const asking = rows.map((/** @type {any} */ r) => r.id);
  if (prev === null) return asking;
  for (const { id, project } of rows) {
    if (prev.includes(id) || (projects.length && !projects.includes(project))) continue;
    notify(notification(id, store.cached?.(id)?.comments ?? []));
  }
  return asking;
}
