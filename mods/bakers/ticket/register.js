// ticket/register: what the ticket module contributes to the registry: its routes, lists,
// forms and the actions its menus run.
import { define } from "../core/registry.js";
import { follow } from "../core/signal.js";
import Actions from "./view/actions.js";
import Context from "./view/context.js";
import FieldPicker from "./view/field-picker.js";
import List from "./view/list.js";
import Rail from "./view/rail.js";
import Status from "./view/status.js";
import RunHeader from "./view/run.js";
import * as commands from "./view/commands.js";
import { showTicketsOf } from "./operations/project.js";
import { projectCounts, ticketRows } from "./presenter/project.js";
import { publishWaiting, windowTask } from "./window.js";
import { selectTicket } from "./tabs.js";
import { showAgent, syncRun } from "./terminal.js";
import { watchTask } from "./watch.js";
import { openRoute } from "../core/router.js";
import { classify, labels } from "./commands.js";
import {
  cancelForm,
  freezeForm,
  moveForm,
  moveNow,
  restartForm,
  stateForm,
  stateNow,
  unfreezeForm,
} from "./form/confirm.js";
import { createForm } from "./form/create.js";
import { ticketEditForm } from "./form/edit.js";
import { sectionForm, sectionNow } from "./form/section.js";
import closed from "./list/closed.js";
import myRuns from "./list/my-runs.js";
import open from "./list/open.js";
import { setFilter } from "./filter.js";
import { getStore, loadError, loadExpired, requestRefresh, serve } from "./store.js";
import { shared } from "herdr";

/**
 * The tab bar decoration of the kind ticket: "Tickets <n>" on the home tab while My runs has tickets.
 * @param {any} _tab @param {{ kind: string | null, home: string | null }} info
 * @returns {{ label?: string } | null}
 */
function decorate(_tab, { kind, home }) {
  if (kind !== "ticket" || !home) return null;
  const mine = /** @type {any} */ (shared("bakers.myRuns")) ?? { count: 0 };
  return mine.count ? { label: `Tickets ${mine.count}` } : null;
}

/** Whether the tickets were read, and why the last read failed. */
const state = () => {
  loadExpired();
  return { loaded: getStore().updated !== null, error: loadError() };
};

/** A project's number of one kind. @param {"open" | "runs"} kind @returns {(project: string) => number} */
const countOf = (kind) => (project) => projectCounts(getStore().tickets).get(project)?.[kind] ?? 0;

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
  // window, cmd-K: centred by Herdr (mods get no window size). A window does not take the
  // keyboard, so Esc reaches the palette only once its field has it: on the first layout, after
  // 600 ms (ui/keyboard.js), on a press inside; a press outside closes it. Esc goes back a page (Herdr closes a dialog or popup
  // on Esc itself, before the mod could go back); the key keeps it one window
  define("route", "ticket.actions", {
    view: Actions,
    open: { kind: "window", key: "bakers.actions", width: 480, height: 490 },
  });
  define("route", "ticket.field-picker", {
    view: FieldPicker,
    open: { kind: "popup", width: 280 },
  }); // popup, props.ticket, props.field, props.base (ticket/fields.js)
  define("rail.item", "ticket", { order: 0, route: "ticket.rail" });
  define("status.item", "ticket", { order: 0, route: "ticket.status" });
  define("tabs.panel", "ticket", { order: 2, label: "Ticket", bordered: true });
  define("tabs.decorate", "ticket", { decorate });
  define("window.task", "ticket.refresh", windowTask());
  // what is asked for (a refresh, a ticket) is read here, with or without a Tickets list
  define("window.task", "ticket.requested", {
    run: (/** @type {import("gpui-kit").AsyncContext} */ cx) => {
      follow(cx, serve);
      serve(cx);
    },
  });
  // the run follows the selected ticket
  define("window.task", "ticket.run", { every: 1000, run: () => syncRun() });
  // a run that starts, ends or stops has its ticket read; a load past its deadline ends
  const watch = watchTask();
  define("window.task", "ticket.watch", { every: watch.every, run: () => watch.run() });
  define("window.task", "ticket.waiting", { every: 2000, run: async () => publishWaiting() });
  // In this order in the actions palette.
  define("command", "goto", commands.goto);
  define("command", "new", commands.create);
  define("command", "tickets", commands.tickets);
  define("command", "panel", commands.panel);
  define("command", "open", commands.open);
  define("command", "actions", commands.actions);
  for (const list of [myRuns, open, closed]) define("list", list.id, list);
  define("form", "create", { build: createForm });
  define("form", "state", { build: stateForm, now: stateNow });
  define("form", "freeze", { build: freezeForm });
  define("form", "unfreeze", { build: unfreezeForm });
  define("form", "move", { build: moveForm, now: moveNow });
  define("form", "cancel", { build: cancelForm });
  define("form", "restart", { build: restartForm });
  define("form", "edit", { build: ticketEditForm });
  define("form", "section", { build: sectionForm, now: sectionNow });
  // What a project shows of its tickets.
  define("project.count", "open-tickets", {
    order: 0,
    state,
    of: countOf("open"),
    text: (/** @type {number | string} */ n) => `${n} open`,
    retry: ["ticket.refresh"],
  });
  define("project.count", "active-runs", {
    order: 1,
    state,
    of: countOf("runs"),
    text: (/** @type {number | string} */ n) => (n === 1 ? "1 run" : `${n} runs`),
    retry: ["ticket.refresh"],
  });
  define("manage.related", "project-tickets", {
    of: "projects",
    label: "Open tickets",
    order: 2,
    rows: (/** @type {string} */ project) => ticketRows(getStore().records(), project),
    state,
    open: (/** @type {string} */ id) => ["ticket.open", id],
    retry: ["ticket.refresh"],
  });
  define("action", "ticket.open", { run: (/** @type {string} */ id) => selectTicket(id) });
  define("action", "ticket.ofProject", { run: showTicketsOf });
  define("action", "ticket.classify", { run: classify });
  define("action", "ticket.labels", { run: labels });
  // the "..." entry and the other menus: like the list's button, nothing while a refresh is open
  define("action", "ticket.refresh", {
    run: () => {
      if (!getStore().loading) requestRefresh();
    },
  });
  define("action", "ticket.showAgent", { run: (/** @type {string} */ id) => showAgent(id) });
  define("action", "ticket.move", {
    run: (/** @type {string} */ id) => openRoute("ticket.actions", { ticket: id, page: "move" }),
  });
  define("action", "ticket.filter", {
    run: (/** @type {Partial<import("./filter.js").Filter>} */ patch) => setFilter(patch),
  });
}
