// ticket/operations/project: Show tickets: the Tickets list on exactly one project. The other
// filters go back to their defaults and the list's search field is emptied (shared
// bakers.searchCleared, which the open list follows): either would hide some of its tickets.
import { share } from "../../core/signal.js";
import { clearFilter, setProjects } from "../filter.js";
import { ensureTicketsTab } from "../tabs.js";

/** @param {string} project its uuid */
export function showTicketsOf(project) {
  setProjects([project]);
  clearFilter();
  share("bakers.searchCleared", Date.now());
  ensureTicketsTab();
}
