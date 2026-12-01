// bk/commands: every write to bakers, and the only place that sends one: `bakers tools <tool> --data <json>` through
// bk/cli.js. The views and bk/data.js call these; they only read through bk/repository.js. A failure is the CLI's
// error, labelled with what was being done.
import { run } from "./cli.js";

/** @param {string} tool @param {Record<string, unknown>} args @param {string} [label] */
const send = (tool, args, label = tool) =>
  run(["tools", tool, "--data", JSON.stringify(args)], label);

/** @param {string} ticket @param {string} state */
export const transition = (ticket, state) =>
  send("tool_api__bakers_ticket_transition", { ticket, state });
/** A ready plan approved: the ticket goes to working. @param {string} ticket */
export const approvePlan = (ticket) =>
  send("tool_api__bakers_ticket_transition", { ticket, state: "working" }, "approve plan");
/** @param {string} ticket @param {boolean} frozen */
export const setFrozen = (ticket, frozen) =>
  send("tool_api__bakers_ticket_update", { ticket, frozen });
/** @param {string} ticket @param {string} reason */
export const cancelRun = (ticket, reason) =>
  send("tool_api__bakers_run_cancel", { ticket, reason });
/** @param {string} title @param {string | null} project */
export const createTicket = (title, project) =>
  send("tool_api__bakers_ticket_create", { title, workflow: "bb_work", project });
/** An answer: a comment, then the label Question off and the ticket unfrozen in one update. @param {string} ticket @param {string} body */
export async function answer(ticket, body) {
  await send("tool_api__bakers_comment_create", { ticket, type: "comment", body }, "answer");
  await send(
    "tool_api__bakers_ticket_update",
    { ticket, labels_remove: ["Question"], frozen: false },
    "unfreeze",
  );
}
