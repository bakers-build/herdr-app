// ticket/tabs: which ticket the window is on. A ticket opens in the middle, with a tab of the bar
// (core/opened.js) but never one of Herdr's: the selection (shared "bakers.selected") is the one source,
// and the block detail-ticket follows it.
// The tab kind "ticket" (ticket/register.js) only recognises leftover ticket tabs of older versions,
// which a window task closes with their lists' tabs.
import { panes, shared, spaces } from "herdr";
import { front, ownRun, showDetail } from "../core/front.js";
import { noteOpen } from "../core/opened.js";
import { share } from "../core/signal.js";
import { parseName } from "../core/tabs.js";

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

/** Whether a tab holds only bakers mod panes: no terminal, so closing it ends no shell or run. A tab
 *  whose panes Herdr has not all told yet does not count.
 *  @param {import("herdr").TabInfo} tab @param {import("herdr").PaneInfo[]} all */
function onlyModPanes(tab, all) {
  const mine = all.filter((p) => p.tab === tab.id);
  return (
    mine.length >= Math.max(1, tab.panes) && mine.every((p) => !p.terminal && p.mod === "bakers")
  );
}

/** The tabs older versions kept for their lists. */
const LISTS = ["Tickets", "Projects"];
/** For this long after a space showed up its tabs and their panes may still arrive. */
const ARRIVE_MS = 10_000;

/** A window task's tick that closes what older versions left as tabs: tickets, and in every space the
 *  tabs Tickets and Projects. A window just started has no spaces yet, so it looks at each space for a
 *  while after that came. Only a tab whose every pane is a bakers mod pane goes, never one with a
 *  terminal or a run; a space that would lose its last tab, and end with it, gets a terminal tab first.
 *  @returns {() => void} */
export function leftoverCloser() {
  /** @type {Map<string, number>} when each space came */
  const since = new Map();
  /** @type {Set<string>} the tabs closed: spaces() may still tell them */
  const gone = new Set();
  return () => {
    const now = Date.now();
    const all = panes();
    for (const space of spaces()) {
      if (!since.has(space.id)) since.set(space.id, now);
      if (now - Number(since.get(space.id)) > ARRIVE_MS) continue;
      const left = space.tabs.filter((t) => !gone.has(t.id));
      const old = left.filter(
        (t) =>
          (LISTS.includes(t.name) || (parseName(t.name)?.kind === KIND && t.status == null)) &&
          onlyModPanes(t, all),
      );
      if (old.length && old.length === left.length)
        ownRun("tab.new", { space: space.id, focus: false });
      for (const t of old) {
        gone.add(t.id);
        ownRun("tab.close", { id: t.id });
      }
    }
  };
}
