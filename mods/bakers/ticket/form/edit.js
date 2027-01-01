// ticket/form/edit: Edit... (E, the web's edit form): the fields the panel can write without a user or
// ticket picker, Estimate, Parent, Type and Recipe; only what changed is written. Title and description
// change on the web.
import * as actions from "../commands.js";
import { estimateText } from "../presenter/properties.js";
import { CLOSED_REASON, fieldEditable, isClosed, RECIPES, TYPES } from "../rules.js";
import { getStore, ready, requestTicket } from "../store.js";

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

/** The Edit... dialog; on a done or cancelled ticket the server takes only the estimate, on one closed in
 *  another state nothing, as its action says. Of a ticket held here it is built at once, so that it stands in
 *  the dialog's first frame (ui/form/dialog.js). @param {{ ticket: string }} p */
export const ticketEditForm = (p) => {
  const held = getStore().cached(p.ticket)?.ticket;
  return held ? editOf(p, held) : readFirst(p);
};

/** @param {{ ticket: string }} p */
const readFirst = async (p) => editOf(p, (await getStore().peek(p.ticket)).ticket);

/** @param {{ ticket: string }} p @param {any} tk */
function editOf(p, tk) {
  if (fieldEditable(tk, "time_estimate")) throw new Error(CLOSED_REASON);
  const def = ticketEditDef(p, tk);
  return isClosed(tk) ? { ...def, fields: def.fields.slice(0, 1) } : def;
}

/** Where a field the dialog writes stands in the ticket, and its words in a refusal.
 *  @type {Record<string, string>} */
const WRITTEN = { time_estimate: "Estimate", parent: "Parent", type: "Type", recipe: "Recipe" };

/** Refuses to write over what somebody changed since the dialog opened: the ticket is read fresh and its
 *  fields compared with those the dialog knows. @param {string} id @param {any} shown
 *  @param {Record<string, unknown>} fields what is to be written */
async function unchanged(id, shown, fields) {
  await ready();
  const fresh = (await getStore().peek(id)).ticket;
  const same = (/** @type {any} */ a, /** @type {any} */ b) => (a || null) === (b || null);
  // what it is to become is no conflict: the answer to an earlier try may have been lost
  const other = Object.keys(fields).filter(
    (f) => !same(fresh[f], shown[f]) && !same(fresh[f], fields[f]),
  );
  if (!other.length) return;
  requestTicket(id);
  const names = other.map((f) => WRITTEN[f]).join(" and ");
  throw new Error(`${names} changed meanwhile. Open Edit... again to see the new value.`);
}

/** @param {{ ticket: string }} p @param {any} tk */
export function ticketEditDef(p, tk) {
  const id = p.ticket;
  /** What the server holds as far as the dialog knows: as it opened, then also what it wrote itself. */
  let known = tk;
  const texts = () => ({
    // Under half a minute estimateText says "-", which parseEstimate cannot read back.
    estimate:
      known.time_estimate && estimateText(known.time_estimate) !== "-"
        ? estimateText(known.time_estimate)
        : "",
    parent: known.parent ?? "",
    type: known.type ?? null,
    recipe: known.recipe ?? null,
  });
  const was = texts();
  const label = (/** @type {string} */ n) => ticketEditFields.find((f) => f.name === n)?.label;
  /** What the values change, as the tools take it. @param {any} v */
  const changes = (v) => {
    const now = texts();
    /** @type {{ time_estimate?: number, parent?: string }} */
    const fields = {};
    /** @type {{ type?: string, recipe?: string }} */
    const terms = {};
    if (String(v.estimate).trim() !== now.estimate) {
      const s = parseEstimate(v.estimate);
      if (s !== null && s !== (known.time_estimate ?? 0)) fields.time_estimate = s;
    }
    const parent = String(v.parent ?? now.parent)
      .trim()
      .toUpperCase();
    if (parent !== now.parent) fields.parent = parent;
    if (v.type && v.type !== now.type) terms.type = v.type;
    if (v.recipe && v.recipe !== now.recipe) terms.recipe = v.recipe;
    return { fields, terms };
  };
  return {
    kind: "dialog",
    title: `Edit ${id}`,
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
        half: true,
        options: choices(TYPES, was.type),
        value: was.type,
      },
      {
        name: "recipe",
        type: "choice",
        label: label("recipe"),
        half: true,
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
      // once something was written, a retry may have nothing left to send
      return known !== tk || Object.keys(c.fields).length || Object.keys(c.terms).length
        ? null
        : { estimate: "Nothing changed." };
    },
    steps: [
      {
        when: (/** @type {any} */ v) => Object.keys(changes(v).fields).length > 0,
        run: async (/** @type {any} */ v) => {
          const { fields, terms } = changes(v);
          await unchanged(id, known, { ...fields, ...terms }); // all of it, before the first write
          await actions.setFields(id, fields);
          known = { ...known, ...fields };
          requestTicket(id); // it stands although the next step fails
        },
        uses: ["estimate", "parent"],
        failed: "Not saved",
      },
      {
        when: (/** @type {any} */ v) => Object.keys(changes(v).terms).length > 0,
        run: async (/** @type {any} */ v) => {
          await unchanged(id, known, changes(v).terms);
          await actions.classify(id, changes(v).terms);
        },
        failed: "Type and recipe not saved",
      },
    ],
    success: `${id} saved`,
    after: () => requestTicket(id),
  };
}
