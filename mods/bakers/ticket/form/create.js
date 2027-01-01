// ticket/form/create: New ticket (N, cmd-shift-N, a project's + in the tree), a minimal dialog: title,
// type, project and description. It offers every readable project as `<workspace> / <project>`, the
// given one chosen, else the one in front: the open project or the selected ticket's. bakers_ticket_create takes the project and the workflow of an
// existing ticket of it; the new ticket then shows in the panel.
import { openTicket, selectedTicket } from "../tabs.js";
import * as actions from "../commands.js";
import { invalidate } from "../../core/stale.js";
import { getStore, requestTicket } from "../store.js";
import { projectWorkflow, ticketProject } from "../repository.js";
import { front } from "../../core/front.js";
import { loadChoices, projectChoices, selectedProject } from "../../project/state.js";

/** @typedef {import("../../project/model.js").Project} Project */

/** The workflow of an existing ticket of the project, else bb_work. @param {string} project */
async function workflowOf(project) {
  const store = getStore();
  for (const t of store.tickets) {
    if (t.project !== project) continue;
    const w = store.cached(t.id)?.ticket?.workflow;
    if (w) return w;
  }
  return (await projectWorkflow(project).catch(() => null)) ?? "bb_work";
}

/**
 * The project choice's labels, `<workspace> / <project>`, each mapped to its uuid; a label two
 * projects would share gets the uuid's start.
 * @param {Project[]} projects @returns {Map<string, string>} label -> uuid
 */
export function projectOptions(projects) {
  /** @type {Map<string, string>} */
  const out = new Map();
  for (const p of projects) {
    const base = `${p.workspace?.name ?? "Other"} / ${p.name}`;
    out.set(out.has(base) ? `${base} · ${p.uuid.slice(0, 8)}` : base, p.uuid);
  }
  return out;
}

/** The project in front, as far as it is known. */
function preferredProject() {
  if (front() === "project") return selectedProject();
  const id = selectedTicket();
  return id ? (getStore().byId(id)?.project ?? null) : null;
}

/**
 * @param {Map<string, string>} options label -> uuid @param {string | null} preferred
 */
function form(options, preferred) {
  const labels = [...options.keys()];
  const first = labels.find((l) => options.get(l) === preferred) ?? labels[0] ?? "";
  return {
    kind: "dialog",
    title: "New ticket",
    fields: [
      { name: "title", type: "input", placeholder: "Title" },
      {
        name: "type",
        type: "choice",
        label: "Type",
        half: true,
        options: ["feature", "bug", "chore"],
        value: "feature",
      },
      {
        name: "project",
        type: "choice",
        label: "Project",
        half: true,
        options: labels,
        value: first,
      },
      { name: "description", type: "textarea", rows: 5, placeholder: "Description (Markdown)" },
    ],
    hint: "Esc cancels",
    keep: "Cancel",
    submit: "Create",
    validate: (/** @type {any} */ v) => {
      if (!String(v.title).trim()) return { title: "A ticket needs a title." };
      if (!options.has(v.project)) return { project: "Choose the ticket's project." };
      return null;
    },
    steps: [
      {
        run: async (/** @type {any} */ v) => {
          const project = /** @type {string} */ (options.get(v.project));
          return actions.create({
            title: String(v.title).trim(),
            project,
            workflow: await workflowOf(project),
            type: v.type,
            description: String(v.description).trim() || null,
          });
        },
        failed: "Not created",
      },
    ],
    after: async (/** @type {any[]} */ results) => {
      const id = results[0]?.identifier;
      if (!id) return invalidate("tickets"); // an answer that does not name it: what changed tells
      requestTicket(id);
      openTicket(id);
    },
  };
}

/**
 * The form, drawn in the dialog's first frame (ui/form/dialog.js) from the project list, which every
 * copy shares and the tree and the window task load early. Only before that list has answered does
 * the build wait for it.
 * @param {{ project?: string }} [p] project: the one chosen at first, by uuid
 */
export function createForm({ project } = {}) {
  if (projectChoices().length)
    return form(projectOptions(projectChoices()), project ?? preferredProject());
  return (async () => {
    const [all, preferred] = await Promise.all([
      loadChoices(),
      (async () => {
        if (project) return project;
        const id = front() === "project" ? null : selectedTicket();
        return id ? await ticketProject(id).catch(() => null) : preferredProject();
      })(),
    ]);
    return form(projectOptions(all), preferred);
  })();
}
