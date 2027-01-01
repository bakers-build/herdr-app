// ticket/presenter/dot: the status of a ticket's run and its dot, from a record of the store or a ticket
// read on its own. Read from Herdr's live data when a view draws, so no request goes out for it.
import { dotOf } from "../../run/presenter/dot.js";
import { statusOfRuns } from "../../run/state.js";
import { runReason, ticketTerminals } from "../terminal.js";

/** @typedef {{ id: string, uuid?: string, runs: import("../../run/model.js").Run[] }} Its a ticket's
 *   identifier, uuid and runs */

/** @param {Its} ticket @param {number} [now] */
export const ticketStatus = ({ id, uuid, runs }, now = Date.now()) =>
  statusOfRuns(runs, ticketTerminals(id, uuid), now);

/** @param {Its & { machine: string | null }} ticket machine: the one its run is on
 *  @param {number} [now] */
export const ticketDot = (ticket, now = Date.now()) =>
  dotOf(
    ticketStatus(ticket, now),
    now,
    runReason({ runs: ticket.runs, claim_machine: ticket.machine }, undefined),
  );
