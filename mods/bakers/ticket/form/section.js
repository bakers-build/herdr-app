// ticket/form/section: the ticket's description edited in a popup, and the text of a section
// (description, acceptance, summary) for the panel. cmd-Enter saves (keys "inline"), Esc writes
// nothing; the description is replaced whole. Acceptance and summary are comments, and comments
// are edited nowhere: their popup only says so. An empty, unchanged or oversized text writes
// nothing. Saving warns once when the description changed since the popup opened.
import { utf8Bytes } from "../../core/format.js";
import * as actions from "../commands.js";
import { readTicket } from "../repository.js";
import { CLOSED_REASON, isClosed, newest, SECTION_LIMITS } from "../rules.js";
import { getStore, requestTicket } from "../store.js";

/** @typedef {"description" | "acceptance" | "summary"} Section */

const CLOSED = CLOSED_REASON;

/** The section's text and the stamp that changes when someone else saves it. @param {any} ticket @param {any[]} comments @param {Section} section */
export function sectionText(ticket, comments, section) {
  if (section === "description") {
    const text = ticket?.description ?? "";
    return { text, stamp: text };
  }
  const c = newest(comments, section);
  return { text: c?.body ?? "", stamp: c?.id ?? null };
}

const capital = (/** @type {string} */ s) => s.charAt(0).toUpperCase() + s.slice(1);

const NOT_EDITED = "Comments are not edited.";

/** @param {{ ticket: string, section: Section }} p */
export const sectionForm = async (p) => {
  if (p.section !== "description") throw new Error(NOT_EDITED);
  return sectionDef(p, await getStore().peek(p.ticket));
};

/** The section form from the detail this copy already read (the panel's), for a dialog that draws
 *  its form in its first frame; null when the ticket was never read. @param {{ ticket: string, section: Section }} p */
export function sectionNow(p) {
  if (p.section !== "description") return null;
  const detail = getStore().cached(p.ticket);
  return detail ? sectionDef(p, detail) : null;
}

/** @param {{ ticket: string, section: Section }} p @param {any} detail */
function sectionDef(p, detail) {
  const id = p.ticket;
  const section = p.section;
  const opened = sectionText(detail.ticket, detail.comments, section);
  const limit = SECTION_LIMITS[section];
  let closedMeanwhile = false;
  return {
    kind: "dialog",
    keys: "inline",
    title: `Edit ${section} of ${id}`,
    text: "Saving replaces the description.",
    fields: [{ name: "body", type: "textarea", rows: 16, size: 12, value: opened.text }],
    hint: "cmd-Enter saves, Esc cancels",
    keep: "Cancel",
    submit: "Save",
    validate: (/** @type {any} */ v) => {
      const text = String(v.body ?? "").trim();
      if (!text) return { body: "Write something first." };
      if (text === opened.text.trim()) return { body: "Nothing changed." };
      const n = utf8Bytes(text);
      return n > limit ? { body: `${n} bytes; the limit is ${limit}.` } : null;
    },
    check: async () => {
      const t = await readTicket(id);
      if (isClosed(t)) {
        closedMeanwhile = true;
        return CLOSED;
      }
      return sectionText(t, t.comments, section).stamp !== opened.stamp
        ? `A newer ${section} of ${id} arrived since you opened this. cmd-Enter again saves over it.`
        : null;
    },
    steps: [
      {
        run: (/** @type {any} */ v) => {
          // The check warns once; a ticket closed meanwhile stays unwritten on the second send.
          if (closedMeanwhile) throw new Error(CLOSED);
          const text = String(v.body).trim();
          return actions.describe(id, text);
        },
        failed: "Not saved",
      },
    ],
    success: `${capital(section)} of ${id} saved`,
    after: () => requestTicket(p.ticket),
  };
}
