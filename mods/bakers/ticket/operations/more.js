// ticket/operations/more: the "..." menu of a ticket: Cancel ticket..., Freeze... or Unfreeze...,
// Restart runs..., Cancel run... (only while a run is active), Spaces... (not on a closed
// ticket), Copy identifier, taken from the ticket's actions; one that cannot run is disabled.
import { ticketActions } from "./actions.js";

const MORE = ["cancelTicket", "freeze", "restart", "cancel", "spaces", "copy"];

/** @param {{ ticket: any, runs: any[] }} detail */
export function moreItems(detail) {
  const actions = ticketActions(detail, null);
  return MORE.flatMap((k) => actions.find((a) => a.key === k) ?? []).map((a) => ({
    label: a.label,
    action: a.action,
    disabled: Boolean(a.reason) || undefined,
    separator: a.key === "copy" || undefined,
  }));
}
