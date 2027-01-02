// ticket/view/commands: the key commands the ticket module answers (keys.json:
// bakers.goto, .tickets, .filter, .my-runs, .refresh, .panel, .new, .open:<id>, .actions). They open overlays, the tree
// and the ticket, so they live with the views. A command with a label is listed in the actions
// palette.
import { setShared, settings, shared } from "herdr";
import { openRoute } from "../../core/router.js";
import { showTree } from "../../core/front.js";
import { treeOverlay } from "../../core/keyboard.js";
import { toggleSide } from "../../core/side.js";
import { refreshing } from "../../core/stale.js";
import { pinnedOnly, setPinnedOnly } from "../../project/state.js";
import { openForm } from "../../ui/form/dialog.js";
import { currentFilter, setFilter } from "../filter.js";
import { activeText } from "../presenter/filter.js";
import { getStore, ready, requestRefresh } from "../store.js";
import { frontTicket, openTicket } from "../tabs.js";

/** cmd-shift-O: the actions palette on its tickets page; a text (goto:<text>) fills its field. */
export const goto = {
  label: "Go to ticket...",
  /** @param {string} arg */
  run(arg) {
    openRoute("ticket.actions", {
      ticket: frontTicket(),
      page: "tickets",
      ...(arg ? { query: arg } : {}),
    });
  },
};

/** cmd-K: the actions palette of the ticket in front (frontTicket); Herdr centres it. */
export const actions = {
  run() {
    openRoute("ticket.actions", { ticket: frontTicket() });
  },
};

/** @typedef {{ x: number, y: number, height: number } | undefined} Bounds */

/** Shares the place below a button, `left` px left of it. @param {string} key @param {Bounds} bounds
 *  @param {number} left */
function tellPlace(key, bounds, left) {
  if (!bounds) return;
  const at = { x: bounds.x - left, y: bounds.y + bounds.height + 4, zoom: zoom() };
  if (JSON.stringify(shared(key)) !== JSON.stringify(at)) setShared(key, at);
}

/** The tree tells where its filter's button is (each block is a copy of the mod), as every pointer move
 *  reports it. @param {Bounds} bounds */
export const filterButtonAt = (bounds) => tellPlace("bakers.filterAt", bounds, 0);
/** And where that of the filters that are on is. @param {Bounds} bounds */
export const activeFiltersAt = (bounds) => tellPlace("bakers.activeFiltersAt", bounds, 16);
const zoom = () => Number(settings().zoom ?? 1);

/** The place below a button; none before the first pointer move, or the first at another zoom.
 *  @param {string} key @returns {{ at?: { x: number, y: number } }} */
function placeOf(key) {
  const at = /** @type {{ x: number, y: number, zoom: number } | undefined} */ (shared(key));
  return at && at.zoom === zoom() ? { at: { x: at.x, y: at.y } } : {};
}

/** Opens the tree's filter below its button, also by key; it gives the tree the keyboard back. While its
 *  place is not known, Herdr chooses one. With a kind it starts with its values, where the filters that
 *  are on stood. @param {import("../presenter/filter.js").Kind} [kind] */
export function openFilter(kind) {
  const place = placeOf(kind ? "bakers.activeFiltersAt" : "bakers.filterAt");
  treeOverlay(openRoute("ticket.filter", kind ? { kind } : {}, place));
}

/** Opens the filters that are on below their button; nothing while none is. */
export function openActiveFilters() {
  if (!activeText(currentFilter(), getStore().user)) return;
  treeOverlay(openRoute("ticket.active-filters", {}, placeOf("bakers.activeFiltersAt")));
}

export const filter = {
  label: "Filter projects and tickets...",
  run() {
    showTree();
    openFilter();
  },
};

export const active = {
  label: "Active filters...",
  run() {
    showTree();
    openActiveFilters();
  },
};

/** The filter's My runs at once; it has no key. */
export const myRuns = {
  label: "My runs on or off",
  run() {
    setFilter({ myRuns: !currentFilter().myRuns });
    showTree();
  },
};

export const pinned = {
  label: "Pinned projects only, on or off",
  run() {
    setPinnedOnly(!pinnedOnly());
    showTree();
  },
};

/** Whether everything is being read, or is about to be: the first load or a full read. */
export const reading = () => getStore().loading || refreshing();

/** Reads everything again: the click on the refresh, its key, its row in cmd-K and R in a project; nothing
 *  while that is under way. */
export function refreshAll() {
  if (!reading()) requestRefresh();
}
export const refresh = { label: "Refresh", run: refreshAll };

export const tickets = { label: "Projects and tickets", run: () => showTree() };

/** cmd-shift-T: the ticket or project to the front; when it is there, its sidebar off and on. */
export const panel = {
  label: "Show detail, hide or show its sidebar",
  run: () => toggleSide(),
};

export const create = { label: "New ticket", run: () => openForm("create") };

/** Shows a ticket in the panel (open:<id>). A ticket outside the list that was read
 *  before is selected at once; the panel shows its cached detail and refreshes it. */
export const open = {
  /** @param {string} id */
  async run(id) {
    if (!id) return;
    await ready();
    const store = getStore();
    let t = store.byId(id);
    const known = t ? null : store.cached(id)?.ticket?.identifier;
    if (known) t = { id: known };
    if (!t) {
      const d = await store.ensure(id).catch(() => null);
      t = d ? { id: d.ticket.identifier } : null;
    }
    if (t) openTicket(t.id);
  },
};
