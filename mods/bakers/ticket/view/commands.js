// ticket/view/commands: the key commands the ticket module answers (keys.json:
// bakers.goto, .tickets, .filter, .my-runs, .refresh, .panel, .new, .open:<id>, .actions). They open overlays, the tree
// and the ticket, so they live with the views. A command with a label is listed in the actions
// palette.
import { setShared, settings, shared } from "herdr";
import { openRoute } from "../../core/router.js";
import { showTree } from "../../core/front.js";
import { treeOverlay } from "../../core/keyboard.js";
import { toggleSide } from "../../core/side.js";
import { pinnedOnly, setPinnedOnly } from "../../project/state.js";
import { openForm } from "../../ui/form/dialog.js";
import { currentFilter, setFilter } from "../filter.js";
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

/** The tree tells where its filter's button is (each block is a copy of the mod), as every pointer move
 *  reports it. @param {{ x: number, y: number, height: number } | undefined} bounds */
export function filterButtonAt(bounds) {
  if (!bounds) return;
  const at = { x: bounds.x, y: bounds.y + bounds.height + 4, zoom: zoom() };
  if (JSON.stringify(shared("bakers.filterAt")) !== JSON.stringify(at))
    setShared("bakers.filterAt", at);
}
const zoom = () => Number(settings().zoom ?? 1);

/** The place below the button; none before the first pointer move, or the first at another zoom.
 *  @returns {{ x: number, y: number } | null} */
function filterAt() {
  const at = /** @type {{ x: number, y: number, zoom: number } | undefined} */ (
    shared("bakers.filterAt")
  );
  return at && at.zoom === zoom() ? { x: at.x, y: at.y } : null;
}

/** Opens the tree's filter below its button, also by key; it gives the tree the keyboard back. While its
 *  place is not known, Herdr chooses one. */
export function openFilter() {
  const at = filterAt();
  treeOverlay(openRoute("ticket.filter", {}, at ? { at } : {}));
}

export const filter = {
  label: "Filter projects and tickets...",
  run() {
    showTree();
    openFilter();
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

/** Reads everything again, as R in the tree does; nothing while that is under way. */
export function refreshAll() {
  if (!getStore().loading) requestRefresh();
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
