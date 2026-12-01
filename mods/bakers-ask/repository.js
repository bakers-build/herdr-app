// repository: what the Asks screen reads of bakers, through JSON:API (api.js); the only place that reads.
import { search } from "./api.js";

/**
 * The newest comments of a ticket's type, oldest first (as the bakers_comment_read tool gave them).
 * @param {string} ticket identifier @param {string} type @param {number} newest
 * @returns {Promise<{ id: string, type: string, body: string, created: string, author: string }[]>}
 */
export async function comments(ticket, type, newest) {
  const rows = await search("bb_comment", "bb_comment", {
    filter: [
      ["ticket_id.identifier", "=", ticket],
      ["bb_comment_type", "IN", [type]],
    ],
    fields: { "bb_comment--bb_comment": ["bb_comment_type", "body", "created", "author_name"] },
    sort: "-created",
    limit: newest,
  });
  return rows
    .map((c) => ({
      id: c.id,
      type: c.bb_comment_type ?? "comment",
      body: c.body ?? "",
      created: c.created,
      author: c.author_name ?? "",
    }))
    .sort((a, b) => String(a.created).localeCompare(String(b.created)));
}
