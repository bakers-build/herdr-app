// ticket/operations/actions: a ticket's actions, the one list its Actions menu (presenter/head.js), the ticket view's
// keys and the actions palette read: the web ticket page's actions in its order (Edit, Cancel
// ticket, Freeze, Restart runs, Copy), then the panel's own (Show agent, Change state, Move to,
// Cancel run, Execute, Large, Blocked by, Open origin when there is one, and Spaces, which a closed ticket does not have); ticket/placement.js names the order. A reason says why an action cannot run now.
import { activeRun } from "../../run/model.js";
import { CLOSED_REASON, fieldEditable, fieldValue, isClosed } from "../rules.js";

/**
 * @typedef {{ key: "edit" | "cancelTicket" | "freeze" | "restart" | "copy" | "agent" | "state"
 *   | "move" | "cancel" | "execute" | "large" | "blockers" | "origin" | "spaces", label: string, keys?: string, reason?: string | null, step?: "state",
 *   action?: any[] }} TicketAction
 */

/** A label of at most 60 letters. @param {string} text */
const short = (text) => (text.length > 60 ? `${text.slice(0, 59)}…` : text);

/** What can be done with an origin: one that is no web address is words to read and copy.
 *  @param {string} origin @returns {TicketAction} */
const originAction = (origin) =>
  /^https?:\/\//.test(origin)
    ? { key: "origin", label: "Open origin", action: ["web.open", origin] }
    : { key: "origin", label: short(`Copy origin: ${origin}`), action: ["copy", origin] };

/**
 * @param {{ ticket: any, runs: any[] }} detail
 * @param {string | null} showReason why Show agent cannot run (runReason), null when it can
 * @returns {TicketAction[]}
 */
export function ticketActions(detail, showReason) {
  const tk = detail.ticket;
  const id = tk.identifier;
  const closed = isClosed(tk) ? CLOSED_REASON : null;
  return [
    {
      key: "edit",
      label: "Edit...",
      keys: "E",
      reason: fieldEditable(tk, "time_estimate") && CLOSED_REASON, // a done one still takes an estimate
      action: ["form.open", "edit", { ticket: id }],
    },
    {
      key: "cancelTicket",
      label: "Cancel ticket...",
      keys: "X",
      reason: closed,
      action: ["form.open", "state", { ticket: id, from: tk.state, to: "cancelled" }],
    },
    {
      key: "freeze",
      label: tk.frozen ? "Unfreeze..." : "Freeze...",
      keys: "F",
      action: ["form.open", tk.frozen ? "unfreeze" : "freeze", { ticket: id }],
    },
    {
      key: "restart",
      label: "Restart runs...",
      reason: closed ?? (tk.frozen ? "A frozen ticket has no runs to restart." : null),
      action: ["form.open", "restart", { ticket: id }],
    },
    { key: "copy", label: "Copy identifier", keys: "Y", action: ["copy", id] },
    {
      key: "agent",
      label: "Show agent",
      keys: "G",
      reason: showReason,
      action: ["ticket.showAgent", id],
    },
    {
      key: "state",
      label: "Change state...",
      step: "state",
      action: ["ticket.state", id],
    },
    { key: "move", label: "Move to...", keys: "R", action: ["ticket.move", id] },
    {
      key: "cancel",
      label: "Cancel run...",
      reason: activeRun(detail.runs) ? null : "No active run",
      action: ["form.open", "cancel", { ticket: id }],
    },
    {
      key: "execute",
      label: "Execute: a shell beside the run",
      reason: showReason,
      action: ["ticket.execute", id],
    },
    {
      key: "large",
      label: "Large: the run in an overlay",
      reason: showReason,
      action: ["ticket.large", id],
    },
    {
      key: "blockers",
      label: "Blocked by...",
      // what blocks a closed ticket can only be read
      reason: tk.blockedBy?.length ? null : closed,
      action: closed
        ? ["ticket.blockers", tk.blockedBy]
        : ["ticket.pick", id, "blocked_by", fieldValue(tk, "blocked_by")],
    },
    ...(tk.origin ? [originAction(tk.origin)] : []),
    ...(closed
      ? []
      : [
          {
            key: /** @type {const} */ ("spaces"),
            label: "Spaces...",
            action: ["spaces.open", "ticket", id],
          },
        ]),
  ];
}
