// ticket/presenter/full: a ticket's comments as drawn: who wrote each, what it is, how old it is.
import { age, firstLine, toMs } from "../../core/format.js";

/** @param {any} detail @param {number} now */
export function comments(detail, now) {
  const list = detail.comments ?? [];
  return list.map((/** @type {any} */ c, /** @type {number} */ i) => ({
    key: c.id ?? String(i),
    type: c.type ?? "comment",
    meta: [c.author ?? "", c.type ?? "comment", age(now - (toMs(c.created) ?? now))],
    body: c.body ?? "",
    firstLine: firstLine(c.body),
    loaded: c.loaded !== false,
  }));
}
