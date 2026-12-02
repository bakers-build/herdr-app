// ticket/register: what the ticket module contributes to the registry: its routes, lists,
// forms and the actions its menus run.
import { define } from "../core/registry.js";
import Actions from "./view/actions.js";
import Context from "./view/context.js";
import LabelPicker from "./view/label-picker.js";
import List from "./view/list.js";
import Rail from "./view/rail.js";
import Status from "./view/status.js";
import RunHeader from "./view/run.js";
import { OverviewView } from "./view/overview.js";
import { TicketView } from "./view/page.js";
import { TicketHead } from "./view/head.js";
import { PaletteView } from "./view/palette.js";
import Switcher from "./view/switcher.js";
import { SwitcherButton } from "./view/switcher-button.js";
import { TicketsItem } from "./view/side-item.js";
import * as commands from "./view/commands.js";
import { windowTask } from "./window.js";
import { showAgent, syncRun } from "./terminal.js";
import { openRoute } from "../core/router.js";
import { WHAT, answer, classify, labels, transition } from "./commands.js";
import {
  cancelForm,
  freezeForm,
  moveForm,
  moveNow,
  stateForm,
  stateNow,
  unfreezeForm,
} from "./form/confirm.js";
import { createForm } from "./form/create.js";
import { sectionForm, sectionNow } from "./form/section.js";
import closed from "./list/closed.js";
import needsMe from "./list/needs-me.js";
import open from "./list/open.js";
import { setFilter } from "./filter.js";
import { bakery, refresh } from "./store.js";
import { shared, setShared, run } from "herdr";
import { loadCli } from "../core/terminal.js";
import { KEY_TERM } from "../chat/state.js";
import { KEY_PEEK, KEY_SETTINGS } from "../shell/state.js";
import {
  KEY_OPEN_REQUEST,
  KEY_PALETTE,
  KEY_SWITCHER,
  closePalette,
  focusPending,
  forgetDocs,
  followRun,
  openPalette,
  openSwitcher,
  parkRuns,
  unaskedRun,
  switcherOpen,
  togglePalette,
} from "./state.js";

/**
 * The tab bar decoration of the kind ticket: "Tickets <n>" on the home tab while tickets need you.
 * @param {any} _tab @param {{ kind: string | null, home: string | null }} info
 * @returns {{ label?: string } | null}
 */
function decorate(_tab, { kind, home }) {
  if (kind !== "ticket" || !home) return null;
  const needs = /** @type {any} */ (shared("bakers.needs")) ?? { count: 0 };
  return needs.count ? { label: `Tickets ${needs.count}` } : null;
}

export function register() {
  // A ticket opens in the panel, never as a tab: the kind keeps the home tab "Tickets" and
  // recognises leftover "<ID> <state>" tabs, which the window task closes; it has no route.
  define("tab", "ticket", {
    match: /^([A-Z][A-Z0-9_]*-\d+) (\S+)$/, // group 1 = key, group 2 = the name's state part
    home: { name: "Tickets", route: "ticket.list", index: 1 },
  });
  define("route", "ticket.list", { view: List }); // tab "Tickets"
  define("route", "ticket.context", { view: Context }); // the right panel's child "ticket"
  define("route", "ticket.run", { view: RunHeader }); // the run header block "run-header" in the panel
  define("route", "ticket.rail", { view: Rail }); // the rail button
  define("route", "ticket.status", { view: Status }); // the status block's item
  define("route", "ticket.overview", { view: OverviewView }); // the Bakery's Tickets screen
  define("route", "ticket.page", { view: TicketView }); // the Bakery's ticket page, under ticket.head
  define("route", "ticket.head", { view: TicketHead }); // the ticket page's head block
  // The Bakery's cmd-K palette and ticket switcher, dialogs Herdr centres (and dims behind).
  define("route", "ticket.palette", {
    view: PaletteView,
    open: { kind: "dialog", width: 560, height: 760 },
  });
  define("route", "ticket.switcher", {
    view: Switcher,
    open: { kind: "dialog", width: 560, height: 460 },
  });
  define("route", "ticket.switcher-button", { view: SwitcherButton });
  define("top.tool", "ticket.switcher-button", { order: 1, route: "ticket.switcher-button" });
  define("route", "ticket.side-item", { view: TicketsItem }); // the Bakery sidebar's Tickets row
  define("side.item", "ticket.side-item", { order: 1, route: "ticket.side-item" });
  // window, cmd-K: centred by Herdr (mods get no window size). A window does not take the
  // keyboard, so Esc reaches the palette only once its field has it: on the first layout, after
  // 600 ms (ui/keyboard.js), on a press inside; a press outside closes it. Esc goes back a page (Herdr closes a dialog or popup
  // on Esc itself, before the mod could go back); the key keeps it one window
  define("route", "ticket.actions", {
    view: Actions,
    open: { kind: "window", key: "bakers.actions", width: 480, height: 490 },
  });
  define("route", "ticket.label-picker", {
    view: LabelPicker,
    open: { kind: "popup", width: 220 },
  }); // popup, props.ticket
  define("rail.item", "ticket", { order: 0, route: "ticket.rail" });
  define("status.item", "ticket", { order: 0, route: "ticket.status" });
  define("tabs.panel", "ticket", { order: 2, label: "Ticket", bordered: true });
  define("tabs.decorate", "ticket", { decorate });
  define("window.task", "ticket.refresh", windowTask());
  define("window.task", "ticket.run", { every: 1000, run: () => syncRun() }); // the run follows the selected ticket
  // In this order in the actions palette.
  define("command", "goto", commands.goto);
  define("command", "new", commands.create);
  define("command", "tickets", commands.tickets);
  define("command", "panel", commands.panel);
  define("command", "open", commands.open);
  define("command", "actions", commands.actions);
  for (const list of [needsMe, open, closed]) define("list", list.id, list);
  define("form", "create", { build: createForm });
  define("form", "state", { build: stateForm, now: stateNow });
  define("form", "freeze", { build: freezeForm });
  define("form", "unfreeze", { build: unfreezeForm });
  define("form", "move", { build: moveForm, now: moveNow });
  define("form", "cancel", { build: cancelForm });
  define("form", "section", { build: sectionForm, now: sectionNow });
  define("action", "ticket.classify", { run: classify });
  define("action", "ticket.labels", { run: labels });
  define("action", "ticket.refresh", { run: () => refresh() });
  // The Asks screen's writes, each failing with its caller's words (by: "bakery" | "asks").
  define("action", "ticket.answer", {
    run: (
      /** @type {string} */ ticket,
      /** @type {string} */ body,
      /** @type {keyof typeof WHAT} */ by,
    ) => answer(ticket, body, WHAT[by].answer),
  });
  define("action", "ticket.approvePlan", {
    run: (/** @type {string} */ ticket, /** @type {keyof typeof WHAT} */ by) =>
      transition(ticket, "working", WHAT[by].approvePlan),
  });
  define("action", "ticket.showAgent", { run: (/** @type {string} */ id) => showAgent(id) });
  define("action", "ticket.move", {
    run: (/** @type {string} */ id) => openRoute("ticket.actions", { ticket: id, page: "move" }),
  });
  define("action", "ticket.filter", {
    run: (/** @type {Partial<import("./filter.js").Filter>} */ patch) => setFilter(patch),
  });
  // The Bakery settings' "Tickets shows", once saved.
  define("action", "ticket.scope", { run: (/** @type {string} */ s) => bakery.setScope(s) });
  // The Bakery's: "open:HERDRAPP-41" (herdr-app do bakers.open:HERDRAPP-41) opens a ticket as a click would; the
  // feed and the herdr CLI's runs every 5 s; another mod's open request and a run terminal's wait every 300 ms.
  define("bakery.command", "open", {
    arg: true,
    run: (/** @type {string} */ arg) => setShared(KEY_OPEN_REQUEST, arg),
  });
  // cmd-K: the palette (or, while it is open, the palette's own: the selected ticket's actions); ⌘⇧I, ⌘⇧O, ⌘⇧N:
  // the palette on Needs you, the ticket search, a new ticket ("pal:needs"). Every other command closes it first.
  define("bakery.command", "actions", { keep: true, run: () => togglePalette() });
  define("bakery.command", "pal", {
    arg: true,
    keep: true,
    run: (/** @type {string} */ arg) => openPalette(arg),
  });
  define("bakery.dismiss", "ticket.palette", { run: () => closePalette() });
  // Closing a tab in the Bakery keeps a running run running: it is parked, not ended.
  define("tab.close", "ticket.run", { run: (/** @type {string} */ tab) => parkRuns(tab) });
  // A run's tab Herdr makes active on its own as the run starts: the shell selects the person's tab again.
  define("tab.unasked", "ticket.run", { run: (/** @type {string} */ tab) => unaskedRun(tab) });
  // Ctrl+Tab ("switcher"), Ctrl+Shift+Tab ("switcher:prev"), ⌘⇧K ("switcher:open"): with no switcher open they
  // open one (Ctrl+Shift+Tab goes to the previous tab instead); an open switcher moves through its own loop.
  define("bakery.command", "switcher", {
    arg: "optional",
    keep: true,
    run: (/** @type {string} */ arg) => {
      if (switcherOpen()) return;
      if (arg === "prev") run("tab.prev");
      else if (arg === "" || arg === "open") openSwitcher();
    },
  });
  // Ticket content an older version kept in shared; it lives in memory now (bakery.js, state.js). Its revisions go
  // when memory is empty, so a revision never names rows or documents this start does not hold.
  define("bakery.task", "ticket.forget", {
    every: null,
    now: true,
    run: () => {
      for (const k of [
        "bakers.tickets",
        "bakers.tickets.all",
        "bakers.tickets.loading.mine",
        "bakers.tickets.loading.all",
        "bakers.ticket.doc",
      ])
        if (shared(k) != null) setShared(k, null);
      bakery.forgetRev();
      forgetDocs();
    },
  });
  define("bakery.task", "ticket.refresh", {
    every: 5000,
    now: true,
    run: (/** @type {import("gpui-kit").Context} */ cx) => {
      cx.spawn(() => bakery.refresh());
      cx.spawn(() => loadCli());
      cx.notify();
    },
  });
  // No overlay survives a Herdr start: an overlay id found then is stale and would block its keys (the switcher's,
  // cmd-K, ctrl-`, the sidebar's edge peek, the settings).
  define("bakery.task", "ticket.overlays", {
    every: null,
    now: true,
    run: () => {
      setShared(KEY_SWITCHER, null);
      for (const k of [KEY_PALETTE, KEY_TERM, KEY_PEEK, KEY_SETTINGS])
        if (shared(k) != null) setShared(k, null);
    },
  });
  // Every 300 ms: a pending run focus, and following the run in front to its ticket's next run.
  define("bakery.task", "ticket.focus", {
    every: 300,
    now: false,
    run: (/** @type {any} */ _cx, /** @type {any} */ owner) => {
      focusPending();
      followRun(owner);
    },
  });
}
