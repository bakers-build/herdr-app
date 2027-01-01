// runner/presenter/palette: the runners' rows in the actions palette: "Spaces..." of the project in
// front, and "Start runner <project> · <machine>" for your own offline runners, once text is typed.
import { front } from "../../core/front.js";
import { selectedProject } from "../../project/state.js";
import { getRunners } from "../store.js";
import { runnerStatus } from "./detail.js";

/** A ticket in front has its own (ticket/operations/actions.js). */
export function openSpacesRow() {
  const project = front() === "project" ? selectedProject() : null;
  return project
    ? [{ key: "project-spaces", label: "Spaces...", action: ["spaces.open", "project", project] }]
    : [];
}

/** @param {string} query @returns {{ key: string, label: string, reason: string | null, action: any[] }[]} */
export function startRows(query) {
  if (!query) return [];
  const { runners, me, machine } = getRunners();
  const rows = runners
    .filter((r) => me && r.owner?.uuid === me.uuid && !r.online)
    .map((r) => {
      const where = [r.project?.name, machine(r.machine)?.name].filter(Boolean).join(" · ");
      return { r, label: `Start runner ${where || r.label}` };
    });
  return rows.map(({ r, label }) => ({
    key: `start-${r.uuid}`,
    label: rows.filter((x) => x.label === label).length > 1 ? `${label} (${r.label})` : label,
    reason: runnerStatus(r.uuid).reason,
    // the palette is gone when it ends: a toast says how
    action: ["runner.start", r.uuid, { toast: true }],
  }));
}
