// ticket/operations/project: Show tickets: the Tickets list on exactly one project. The other
// filters go back to their defaults and the list's search field is emptied (shared
// bakers.searchCleared, seen by the list's poll): either would hide some of its tickets.
import { setShared } from "herdr";
import { clearFilter, setProjects } from "../filter.js";
import { ensureTicketsTab } from "../tabs.js";

/** @param {string} project its uuid */
export function showTicketsOf(project) {
  setProjects([project]);
  clearFilter();
  setShared("bakers.searchCleared", Date.now());
  ensureTicketsTab();
}
