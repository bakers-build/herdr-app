// ticket/presenter/project: a project's open tickets in memory, as rows.
import { STATES } from "../rules.js";

/** Its place in the workflow; an unknown state comes last. @param {string | null} state */
const place = (state) => {
  const i = STATES.indexOf(state ?? "");
  return i < 0 ? STATES.length : i;
};

/** A project's open tickets in workflow order, each state as the store has it.
 *  @param {any[]} records the store's records @param {string} project
 *  @returns {{ id: string, label: string, note: string }[]} */
export const ticketRows = (records, project) =>
  records
    .filter((r) => r.project === project && !r.closed)
    .map((r, i) => ({ r, i }))
    .sort((a, b) => place(a.r.state) - place(b.r.state) || a.i - b.i)
    .map(({ r }) => ({ id: r.id, label: `${r.id} ${r.title}`, note: r.state ?? "" }));
