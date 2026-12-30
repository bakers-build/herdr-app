// ticket/tabs: which ticket the window is on. A ticket opens in the middle, never as a tab: the
// selection (shared "bakers.selected") is the one source, and the block detail-ticket follows it.
// The tab kind "ticket" (ticket/register.js) only keeps the home tab "Tickets" and
// recognises leftover ticket tabs of older versions, which the window task closes.
import { panes, shared } from "herdr";
import { front, showDetail } from "../core/front.js";
import { share } from "../core/signal.js";
import { closeWhere, openHome } from "../core/tabs.js";

const KIND = "ticket";

/** The selected ticket's identifier, or null. @returns {string | null} */
export function selectedTicket() {
  return /** @type {string | null} */ (shared("bakers.selected")) ?? null;
}

/** Selects a ticket and shows it in the middle. @param {string} id @param {{ keyboard?: boolean }} [opts]
 *  as for showDetail */
export function selectTicket(id, opts) {
  share("bakers.selected", id);
  showDetail(KIND, opts);
}

export function ensureTicketsTab() {
  openHome(KIND);
}

/** The ticket the window is on: the selected one while it is in front, also while its run has the
 *  keyboard; else null. @returns {string | null} */
export const frontTicket = () => (front() === KIND ? selectedTicket() : null);

/** Whether a tab holds only bakers mod panes: no terminal, so closing it ends no shell or run.
 *  @param {string} tabId @param {import("herdr").PaneInfo[]} all */
function onlyModPanes(tabId, all) {
  const mine = all.filter((p) => p.tab === tabId);
  return mine.length > 0 && mine.every((p) => p.terminal == null && p.mod === "bakers");
}

/** Closes the ticket tabs left from versions that opened tickets as tabs: a tab named like one
 *  whose every pane is a bakers mod pane; never "Tickets", never a tab with a terminal or a run. */
export function closeAll() {
  const all = panes();
  closeWhere(KIND, ({ tab }) => tab.status == null && onlyModPanes(tab.id, all));
}
