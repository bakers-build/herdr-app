// ticket/tabs: which ticket the window is on. A ticket opens in the middle, with a tab of the bar
// (core/opened.js) but never one of Herdr's: the selection (shared "bakers.selected") is the one source,
// and the block detail-ticket follows it.
// The tab kind "ticket" (ticket/register.js) only recognises leftover ticket tabs of older versions,
// which the window task closes with their lists' tabs.
import { panes, shared, spaces } from "herdr";
import { front, ownRun, showDetail } from "../core/front.js";
import { noteOpen } from "../core/opened.js";
import { share } from "../core/signal.js";
import { closeWhere } from "../core/tabs.js";

const KIND = "ticket";

/** The selected ticket's identifier, or null. @returns {string | null} */
export function selectedTicket() {
  return /** @type {string | null} */ (shared("bakers.selected")) ?? null;
}

/** @param {string | null} id */
export const selectTicket = (id) => share("bakers.selected", id);

/** Selects a ticket and shows it in the middle. @param {string} id
 *  @param {{ keyboard?: boolean, as?: import("../core/opened.js").As }} [opts] keyboard: as for
 *  showDetail; as: its tab */
export function openTicket(id, { as, ...opts } = {}) {
  noteOpen(KIND, id, as);
  selectTicket(id);
  showDetail(KIND, opts);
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

/** The tabs older versions kept for their lists. */
const LISTS = ["Tickets", "Projects"];

/** Closes what older versions left as tabs: tickets, and in every space the tabs Tickets and
 *  Projects. Only a tab whose every pane is a bakers mod pane, never one with a terminal or a run; a
 *  space that would lose its last tab, and end with it, gets a terminal tab first. */
export function closeAll() {
  const all = panes();
  closeWhere(KIND, ({ tab }) => tab.status == null && onlyModPanes(tab.id, all));
  for (const space of spaces()) {
    const old = space.tabs.filter((t) => LISTS.includes(t.name) && onlyModPanes(t.id, all));
    if (old.length && old.length === space.tabs.length)
      ownRun("tab.new", { space: space.id, focus: false });
    for (const t of old) ownRun("tab.close", { id: t.id });
  }
}
