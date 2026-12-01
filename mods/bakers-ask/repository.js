// repository: what the Asks screen reads of bakers, through JSON:API (api.js); the only place that reads.
import { search } from "./api.js";

const FIELDS = {
  "bb_comment--bb_comment": [
    "bb_comment_type",
    "body",
    "created",
    "author_name",
    "drupal_internal__id",
  ],
};

/** By creation time, then numeric id (the tool's `created ASC, id ASC`). @param {any[]} rows */
const oldestFirst = (rows) =>
  [...rows].sort(
    (a, b) =>
      String(a.created).localeCompare(String(b.created)) ||
      Number(a.drupal_internal__id ?? 0) - Number(b.drupal_internal__id ?? 0),
  );

/**
 * The newest comments of a ticket's type, oldest first (as the bakers_comment_read tool gave them). The type
 * "comment" is also the comments with no type (SQL NULL, which IN never matches), as in the bakers mod. A ticket that
 * is missing or not readable fails as the tool did; one without matching comments gives [].
 * @param {string} ticket identifier @param {string} type @param {number} newest
 * @returns {Promise<{ id: string, type: string, body: string, created: string, author: string }[]>}
 */
export async function comments(ticket, type, newest) {
  const read = (/** @type {import("./api.js").Condition} */ ofType) =>
    search("bb_comment", "bb_comment", {
      filter: [["ticket_id.identifier", "=", ticket], ofType],
      fields: FIELDS,
      sort: "-created,-drupal_internal__id",
      limit: newest,
    });
  const found = (
    await Promise.all([
      read(["bb_comment_type", "IN", [type]]),
      ...(type === "comment" ? [read(["bb_comment_type", "IS NULL"])] : []),
    ])
  ).flat();
  const rows = oldestFirst(found).slice(-newest);
  if (!rows.length) {
    const [t] = await search("bb_ticket", "bb_ticket", {
      filter: [["identifier", "=", ticket]],
      fields: { "bb_ticket--bb_ticket": ["identifier"] },
      limit: 1,
    });
    if (!t) throw new Error(`Invalid input: Ticket ${ticket} does not exist or is not readable.`);
  }
  return rows.map((c) => ({
    id: c.id,
    type: c.bb_comment_type ?? "comment",
    body: c.body ?? "",
    created: c.created,
    author: c.author_name ?? "",
  }));
}
