// commands: every write the Asks screen sends to bakers, and the only place that sends one (`bakers tools`, through
// cli.js). The cards read through repository.js.
import { call } from "./cli.js";

/** An answer: a comment, then the label Question off and the ticket unfrozen in one update. @param {string} ticket @param {string} body */
export async function answer(ticket, body) {
  await call("tool_api__bakers_comment_create", { ticket, type: "comment", body });
  await call("tool_api__bakers_ticket_update", {
    ticket,
    labels_remove: ["Question"],
    frozen: false,
  });
}

/** A ready plan approved: the ticket goes to working. @param {string} ticket */
export const approve = (ticket) =>
  call("tool_api__bakers_ticket_transition", { ticket, state: "working" });
