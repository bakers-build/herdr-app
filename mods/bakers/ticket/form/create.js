// ticket/form/create: New ticket (N, cmd-shift-N, the header button), a minimal dialog: title,
// type, project and description. With exactly one project chosen in the list's Projects filter
// the ticket goes there and the form asks nothing; otherwise it offers the chosen projects, or
// every readable one when none is chosen, as `<workspace> / <project>`, the selected ticket's
// project first if offered. bakers_ticket_create takes the project and the workflow of an
// existing ticket of it; the new ticket then shows in the panel. Frame 5 is not a pixel target.
import { selectTicket, selectedTicket } from "../tabs.js";
import * as actions from "../commands.js";
import { currentProjects } from "../filter.js";
import { getStore, requestRefresh, requestTicket } from "../store.js";
import { projectWorkflow, ticketProject } from "../repository.js";
import { loadChoices, projectChoices } from "../../project/state.js";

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

/** The selected ticket's project, as far as the store knows it. */
function selectedProject() {
  const id = selectedTicket();
  return id ? (getStore().byId(id)?.project ?? null) : null;
}

/** The form's project choice: the chosen projects, or every readable one when none is chosen. */
function offered() {
  const chosen = currentProjects();
  const all = projectChoices();
  return projectOptions(chosen.length ? all.filter((p) => chosen.includes(p.uuid)) : all);
}

/**
 * The form for a fixed project (uuid), or for a choice among `options` (label -> uuid).
 * @param {string | null} fixed @param {Map<string, string>} options @param {string | null} preferred
 */
function form(fixed, options, preferred) {
  const labels = [...options.keys()];
  const first = labels.find((l) => options.get(l) === preferred) ?? labels[0] ?? "";
  return {
    kind: "dialog",
    title: "New ticket",
    size: 16,
    fields: [
      { name: "title", type: "input", placeholder: "Title" },
      { name: "type", type: "choice", options: ["feature", "bug", "chore"], value: "feature" },
      ...(fixed ? [] : [{ name: "project", type: "choice", options: labels, value: first }]),
      { name: "description", type: "textarea", rows: 6, placeholder: "Description (Markdown)" },
    ],
    hint: "Esc cancels",
    keep: "Cancel",
    submit: "Create",
    validate: (/** @type {any} */ v) => {
      if (!String(v.title).trim()) return { title: "A ticket needs a title." };
      if (!fixed && !options.has(v.project)) return { project: "Choose the ticket's project." };
      return null;
    },
    steps: [
      {
        run: async (/** @type {any} */ v) => {
          const project = fixed ?? /** @type {string} */ (options.get(v.project));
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
      if (!id) return requestRefresh(); // an answer that does not name it: only the list can tell
      requestTicket(id);
      selectTicket(id);
    },
  };
}

/**
 * The form, drawn in the dialog's first frame (ui/form/dialog.js): with one chosen project at
 * once, else from the project list, which every copy shares and the list, the palette and the
 * window task load early. Only before that list has answered does the build wait for it.
 */
export function createForm() {
  const chosen = currentProjects();
  if (chosen.length === 1) return form(chosen[0], new Map(), null);
  if (projectChoices().length) return form(null, offered(), selectedProject());
  return (async () => {
    const [, preferred] = await Promise.all([
      loadChoices(),
      (async () => {
        const id = selectedTicket();
        return id ? await ticketProject(id).catch(() => null) : null;
      })(),
    ]);
    return form(null, offered(), preferred);
  })();
}
