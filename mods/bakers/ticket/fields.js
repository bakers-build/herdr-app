// ticket/fields: the inspector's fields edited in place, as the web edits them: what each picker
// offers (PICKS, fieldOptions), and saveField, which writes one change at once. Before writing it
// reads the ticket fresh and refuses when the field's server value is no longer the one shown
// (R10). Its outcome, "Saved" or why not, is published as shared bakers.fieldNote
// ({ ticket, field, text, error, at }) for the panel to show at the field: a picker is its own
// mod copy (an overlay), so the note crosses copies. Then the ticket is read again, which
// reloads the panel. No drawing.
import { shared } from "herdr";
import { classify } from "../core/errors.js";
import { share } from "../core/signal.js";
import * as commands from "./commands.js";
import { byName, noValues } from "./filter.js";
import { parseEstimate } from "./form/edit.js";
import { estimateText } from "./presenter/context.js";
import { listRunners, searchTickets } from "./repository.js";
import { CLOSING, fieldValue, RECIPES, TYPES } from "./rules.js";
import { getStore, ready, requestTicket } from "./store.js";

/** Why a save was refused because the field changed since it was shown. */
export const CONFLICT = "Someone changed this meanwhile. The page shows their value.";

/**
 * @typedef {{ key: string, label: string, value: any }} Option
 * @typedef {{ multi?: boolean, clear?: string, search?: boolean, remote?: boolean }} Pick
 *   multi: several values, toggled, the picker stays open; clear: the row that empties the field
 *   (none where the tool cannot clear it); search: a text field above the rows, which filters the
 *   rows read, or with remote, searches the server again
 */

/** The fields edited with a picker. Runner, Type and Recipe have no clear row: neither
 *  bakers_ticket_update (runner) nor bakers_ticket_classify can empty them.
 *  @type {Record<string, Pick>} */
export const PICKS = {
  assignee_user_id: { clear: "Unassigned", search: true },
  reviewers: { multi: true, clear: "No reviewers", search: true },
  ticket_type: {},
  priority: { clear: "No priority" },
  labels: { multi: true, clear: "No labels", search: true },
  conductor_id: {},
  recipe: {},
  parent_id: { clear: "No parent", search: true, remote: true },
  blocked_by: { multi: true, clear: "Nothing blocking", search: true, remote: true },
};

const PRIORITIES = [
  { key: "1", label: "High", value: 1 },
  { key: "2", label: "Medium", value: 2 },
  { key: "3", label: "Low", value: 3 },
];

/** Names as options, with the current one the list does not know. @param {string[]} names @param {unknown} current */
const named = (names, current) =>
  [...names, ...(typeof current === "string" && !names.includes(current) ? [current] : [])].map(
    (n) => ({ key: n, label: n, value: n }),
  );

/** Text matched without regard to case. @param {string} text @param {string} query */
export const matches = (text, query) => text.toLowerCase().includes(query.trim().toLowerCase());

/**
 * The choices of a picker, read when it opens (and per search for a remote one, the tickets):
 * options, and a note row (disabled) when there is nothing to offer.
 * @param {string} field @param {{ ticket: string, base: any, query: string }} o
 * @returns {Promise<{ options: Option[], note: string | null }>}
 */
export async function fieldOptions(field, o) {
  await ready();
  if (field === "priority") return { options: PRIORITIES, note: null };
  if (field === "ticket_type") return { options: named(TYPES, o.base), note: null };
  if (field === "recipe") return { options: named(RECIPES, o.base), note: null };
  const store = getStore();
  const project = await store.projectOf(o.ticket);
  if (field === "assignee_user_id" || field === "reviewers")
    return {
      options: (await commands.listMembers(project)).map((m) => ({
        key: m.uuid,
        label: m.name,
        value: m.uuid,
      })),
      note: null,
    };
  if (field === "conductor_id")
    return {
      options: (await listRunners(project)).map((c) => ({
        key: c.uuid,
        label: c.name,
        value: c.uuid,
      })),
      note: null,
    };
  if (field === "labels") {
    // its workspace's catalog lands after the tickets
    if (!store.catalogOfTicket(o.ticket)) await store.catalogRead;
    const catalog = store.catalogOfTicket(o.ticket);
    const names = [...new Set([...(catalog?.labels ?? []), ...(o.base ?? [])])].sort(byName);
    const ok = catalog && !catalog.error;
    return {
      options: named(names, null),
      note: ok && names.length ? null : noValues("label", catalog),
    };
  }
  if (field === "parent_id" || field === "blocked_by") {
    const found = (await searchTickets(o.query, [project])).filter(
      (t) => !t.closed && !CLOSING.includes(t.state) && t.identifier !== o.ticket,
    );
    const options = found.map((t) => ({
      key: t.identifier,
      label: `${t.identifier} · ${t.title}`,
      value: t.identifier,
    }));
    // a current one the search does not find stays listed, so it can be taken away
    const base = field === "blocked_by" ? (o.base ?? []) : o.base ? [o.base] : [];
    const missing = base
      .filter((/** @type {string} */ id) => !options.some((x) => x.key === id))
      .map((/** @type {string} */ id) => ({ key: id, label: id, value: id }));
    return { options: [...missing, ...options], note: null };
  }
  return { options: [], note: null };
}

/** Why an estimate or origin typed in place cannot be saved. */
export const INLINE_ERRORS = {
  time_estimate: "Write the estimate like 4, 4:30 or 8h 30m.",
  origin: "Enter a full http or https URL.",
};

/**
 * What a text typed in place saves: { value } (null clears) or { error } when unreadable.
 * Estimate: 4, 4:30 or 8h 30m in seconds; origin: a full http or https URL.
 * @param {string} field @param {string} text @returns {{ value: any } | { error: string }}
 */
export function readInline(field, text) {
  const t = String(text ?? "").trim();
  if (field === "time_estimate") {
    const s = parseEstimate(t);
    return s === null ? { error: INLINE_ERRORS.time_estimate } : { value: s || null };
  }
  if (!t) return { value: null };
  let ok = false;
  try {
    ok = /^https?:$/.test(new URL(t).protocol) && /^https?:\/\/[^\s/]+/i.test(t);
  } catch {
    ok = false;
  }
  return ok ? { value: t } : { error: INLINE_ERRORS.origin };
}

/** The text an estimate or origin starts from when edited in place. @param {string} field @param {any} base */
export function inlineText(field, base) {
  if (field !== "time_estimate") return base ?? "";
  const text = estimateText(base);
  return text === "-" ? "" : text;
}

/** @param {any[]} add @param {any[]} remove @param {string} added @param {string} removed */
const listChange = (add, remove, added, removed) =>
  add?.length ? { [added]: add } : { [removed]: remove };

/** How one change of a field is written. A change is { value } (null clears) for a single field,
 *  { add } or { remove } for a list. @type {Record<string, (ticket: string, c: any) => Promise<unknown>>} */
const WRITES = {
  assignee_user_id: (t, c) => commands.setFields(t, { assignee: c.value ?? "" }),
  reviewers: (t, c) =>
    commands.setFields(t, listChange(c.add, c.remove, "reviewers_add", "reviewers_remove")),
  ticket_type: (t, c) => commands.setTerms(t, { type: c.value }),
  priority: (t, c) => commands.setFields(t, { priority: c.value ?? 0 }),
  labels: (t, c) =>
    commands.setFields(t, listChange(c.add, c.remove, "labels_add", "labels_remove")),
  conductor_id: (t, c) => commands.setRunner(t, c.value),
  recipe: (t, c) => commands.setTerms(t, { recipe: c.value }),
  parent_id: (t, c) => commands.setFields(t, { parent: c.value ?? "" }),
  blocked_by: (t, c) =>
    commands.setFields(t, listChange(c.add, c.remove, "blocked_by_add", "blocked_by_remove")),
  time_estimate: (t, c) => commands.setFields(t, { time_estimate: c.value ?? 0 }),
  origin: (t, c) => commands.setFields(t, { origin: c.value ?? "" }),
};

/** @param {unknown} a @param {unknown} b */
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** Shows an outcome at the field, in every copy. @param {string} ticket @param {string} field @param {string} text @param {boolean} error */
export function publishNote(ticket, field, text, error) {
  share("bakers.fieldNote", { ticket, field, text, error, at: Date.now() });
}

/** How long a note shows at its field. */
export const NOTE_MS = 10_000;

/** The ticket's last note, however old, or null. @param {string} ticket
 *  @returns {{ ticket: string, field: string, text: string, error: boolean, at: number } | null} */
export function lastNote(ticket) {
  const n = /** @type {any} */ (shared("bakers.fieldNote"));
  return n && n.ticket === ticket ? n : null;
}

/** The note to show for the ticket: its last one, for NOTE_MS; else null. @param {string} ticket */
export function fieldNote(ticket) {
  const n = lastNote(ticket);
  return n && Date.now() - n.at < NOTE_MS ? n : null;
}

/** Takes the note of the ticket away (only one of `field`, when given): a new change begins.
 *  @param {string} ticket @param {string} [field] */
export function clearNote(ticket, field) {
  const n = lastNote(ticket);
  if (n && (!field || n.field === field)) share("bakers.fieldNote", null);
}

/** Takes exactly this note away, once its time is over; a newer one stays.
 *  @param {{ ticket: string, at: number }} note */
export function endNote(note) {
  if (lastNote(note.ticket)?.at === note.at) share("bakers.fieldNote", null);
}

/**
 * Writes one change of a field at once, unless the server's value is no longer `base`, the
 * value shown when the change began; then publishes the outcome and has the ticket read again.
 * What the check reads is only compared, so one save changes the store once.
 * @param {string} ticket identifier @param {string} field @param {unknown} base @param {any} change
 * @returns {Promise<"saved" | "conflict" | "error">}
 */
export async function saveField(ticket, field, base, change) {
  /** @type {"saved" | "conflict" | "error"} */
  let outcome = "saved";
  try {
    await ready();
    const fresh = (await getStore().peek(ticket)).ticket;
    if (!same(fieldValue(fresh, field), base)) {
      outcome = "conflict";
      publishNote(ticket, field, CONFLICT, true);
    } else {
      await WRITES[field](ticket, change);
      publishNote(ticket, field, "Saved", false);
    }
  } catch (e) {
    outcome = "error";
    publishNote(ticket, field, classify(e)?.message ?? String(e), true);
  }
  requestTicket(ticket);
  return outcome;
}
