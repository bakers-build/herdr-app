// ticket/form/edit: title and description of a ticket, edited in place (a click on the title).
// The description is replaced whole without a revision check (API), so the form warns once when
// the ticket changed since editing began; sending again saves over it. And Edit... (E, the web's
// edit form): the fields the panel can write without a user or ticket picker, Estimate, Parent,
// Type and Recipe; only what changed is written.
import * as actions from "../commands.js";
import { estimateText } from "../presenter/context.js";
import { readTicket } from "../repository.js";
import { CLOSED_REASON, isClosed, RECIPES, stamp, TYPES } from "../rules.js";
import { getStore, requestTicket } from "../store.js";

/** @param {any} ticket */
export function editForm(ticket) {
  const id = ticket.identifier;
  const base = stamp(ticket);
  return {
    kind: "inline",
    gap: 8,
    fields: [
      { name: "title", type: "input", value: ticket.title ?? "", size: 22, strong: true },
      {
        name: "description",
        type: "textarea",
        value: ticket.description ?? "",
        rows: 10,
        size: 13,
        heading: "Description",
      },
    ],
    hint: "cmd-Enter saves, Esc cancels",
    buttons: [],
    defaultVariant: "save",
    check: async () =>
      stamp(await readTicket(id)) !== base
        ? `${id} changed since you started editing. cmd-Enter again saves over it.`
        : null,
    steps: [
      {
        run: (/** @type {any} */ v) =>
          actions.edit(id, { title: v.title, description: v.description }),
        failed: "Not saved",
      },
    ],
  };
}

/** The Edit... dialog's fields, in the web edit form's order (ticket/placement.js `edit`). */
export const ticketEditFields = [
  { name: "estimate", label: "Estimate" },
  { name: "parent", label: "Parent" },
  { name: "type", label: "Type" },
  { name: "recipe", label: "Recipe" },
];

/** Seconds of "4" (hours), "4:30" (hours and minutes), "8h", "45m", "6h 30m"; 0 for an empty
 *  text; null when unreadable. @param {string} text */
export function parseEstimate(text) {
  const t = String(text ?? "").trim();
  if (!t) return 0;
  if (/^\d+$/.test(t)) return Number(t) * 3600;
  const hm = t.match(/^(\d+):([0-5]\d)$/);
  if (hm) return Number(hm[1]) * 3600 + Number(hm[2]) * 60;
  const m = t.match(/^(?:(\d+)\s*h)?\s*(?:(\d+)\s*m)?$/i);
  if (!m || (m[1] === undefined && m[2] === undefined)) return null;
  return Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60;
}

/** The choices with the current value, also one the list does not know. @param {string[]} list @param {string | null} v */
const choices = (list, v) => (!v || list.includes(v) ? list : [...list, v]);

/** The Edit... dialog; a closed ticket refuses it, as its action says. @param {{ ticket: string }} p */
export const ticketEditForm = async (p) => {
  const tk = (await getStore().peek(p.ticket)).ticket;
  if (isClosed(tk)) throw new Error(CLOSED_REASON);
  return ticketEditDef(p, tk);
};

/** @param {{ ticket: string }} p @param {any} tk */
export function ticketEditDef(p, tk) {
  const id = p.ticket;
  const was = {
    // Under half a minute estimateText says "-", which parseEstimate cannot read back.
    estimate:
      tk.time_estimate && estimateText(tk.time_estimate) !== "-"
        ? estimateText(tk.time_estimate)
        : "",
    parent: tk.parent ?? "",
    type: tk.type ?? null,
    recipe: tk.recipe ?? null,
  };
  const label = (/** @type {string} */ n) => ticketEditFields.find((f) => f.name === n)?.label;
  /** What the values change, as the tools take it. @param {any} v */
  const changes = (v) => {
    /** @type {{ time_estimate?: number, parent?: string }} */
    const fields = {};
    /** @type {{ type?: string, recipe?: string }} */
    const terms = {};
    if (String(v.estimate).trim() !== was.estimate) {
      const s = parseEstimate(v.estimate);
      if (s !== null && s !== (tk.time_estimate ?? 0)) fields.time_estimate = s;
    }
    const parent = String(v.parent).trim().toUpperCase();
    if (parent !== was.parent) fields.parent = parent;
    if (v.type && v.type !== was.type) terms.type = v.type;
    if (v.recipe && v.recipe !== was.recipe) terms.recipe = v.recipe;
    return { fields, terms };
  };
  return {
    kind: "dialog",
    title: `Edit ${id}`,
    size: 16,
    fields: [
      {
        name: "estimate",
        type: "input",
        label: label("estimate"),
        value: was.estimate,
        placeholder: "8h 30m",
      },
      {
        name: "parent",
        type: "input",
        label: label("parent"),
        value: was.parent,
        placeholder: "SHOP-7",
      },
      {
        name: "type",
        type: "choice",
        label: label("type"),
        options: choices(TYPES, was.type),
        value: was.type,
      },
      {
        name: "recipe",
        type: "choice",
        label: label("recipe"),
        options: choices(RECIPES, was.recipe),
        value: was.recipe,
      },
    ],
    hint: "Esc cancels",
    keep: "Cancel",
    submit: "Save",
    validate: (/** @type {any} */ v) => {
      if (parseEstimate(v.estimate) === null)
        return { estimate: "Write the estimate like 8h, 45m or 6h 30m." };
      const c = changes(v);
      return Object.keys(c.fields).length || Object.keys(c.terms).length
        ? null
        : { estimate: "Nothing changed." };
    },
    steps: [
      {
        when: (/** @type {any} */ v) => Object.keys(changes(v).fields).length > 0,
        run: async (/** @type {any} */ v) => {
          await actions.setFields(id, changes(v).fields);
          requestTicket(id); // it stands although the next step fails
        },
        failed: "Not saved",
      },
      {
        when: (/** @type {any} */ v) => Object.keys(changes(v).terms).length > 0,
        run: (/** @type {any} */ v) => actions.classify(id, changes(v).terms),
        failed: "Type and recipe not saved",
      },
    ],
    success: `${id} saved`,
    after: () => requestTicket(id),
  };
}
