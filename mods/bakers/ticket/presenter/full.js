// ticket/presenter/full: a ticket's comments as drawn: what each is, who wrote it, how old it is.
import { age, firstLine, toMs } from "../../core/format.js";

/** The types that are not called by their name. @type {Record<string, string>} */
const TYPES = { acceptance: "Acceptance criteria", testing_instruction: "Testing" };

/** A comment's type in words. @param {string} type */
function typeName(type) {
  const words = TYPES[type] ?? type.replaceAll("_", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** @param {any} detail @param {number} now */
export function comments(detail, now) {
  const list = detail.comments ?? [];
  return list.map((/** @type {any} */ c, /** @type {number} */ i) => ({
    key: c.id ?? String(i),
    type: c.type ?? "comment",
    meta: [typeName(c.type ?? "comment"), c.author ?? "", age(now - (toMs(c.created) ?? now))],
    body: c.body ?? "",
    firstLine: firstLine(c.body),
    loaded: c.loaded !== false,
  }));
}
