// ticket/view/commands: the key commands the ticket module answers (keys.json:
// bakers.goto, .tickets, .filter, .panel, .new, .open:<id>, .actions). They open overlays, the tree
// and the ticket, so they live with the views. A command with a label is listed in the actions
// palette.
import { openRoute } from "../../core/router.js";
import { showTree, treeOverlay } from "../../core/front.js";
import { toggleSide } from "../../core/side.js";
import { openForm } from "../../ui/form/dialog.js";
import { getStore, ready } from "../store.js";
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

/** Opens the tree's filter, which gives the tree the keyboard back. */
export const openFilter = () => treeOverlay(openRoute("ticket.filter"));

export const filter = {
  label: "Filter projects and tickets...",
  run() {
    showTree();
    openFilter();
  },
};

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
