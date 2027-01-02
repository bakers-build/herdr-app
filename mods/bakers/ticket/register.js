// ticket/register: what the ticket module contributes to the registry: its routes, lists,
// forms and the actions its menus run.
import { define } from "../core/registry.js";
import { openMenu } from "../ui/components/menu.js";
import Actions from "./view/actions.js";
import Comment from "./view/comment.js";
import Comments, { commentCount } from "./view/comments.js";
import Context from "./view/context.js";
import FieldPicker from "./view/field-picker.js";
import ActiveFilters, { WIDTH as FILTERS_WIDTH } from "./view/active-filters.js";
import FilterMenu from "./view/filter.js";
import Status from "./view/status.js";
import ActiveRuns from "./view/active-runs.js";
import Tree from "./view/tree.js";
import RunHeader from "./view/run.js";
import ProjectRuns, { runCount } from "./view/project-runs.js";
import Properties from "./view/properties.js";
import RunBar from "./view/run-bar.js";
import Runs from "./view/runs.js";
import { testable } from "./view/testing.js";
import { openCount, strongestDot } from "./presenter/stats.js";
import * as commands from "./view/commands.js";
import { windowTask } from "./window.js";
import { leftoverCloser, openTicket, selectedTicket, selectTicket } from "./tabs.js";
import { execute, large, openRun, runArea, runChild, showAgent } from "./terminal.js";
import { watchTask } from "./watch.js";
import { noteOpen } from "../core/opened.js";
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
import closed from "./list/closed.js";
import myRuns from "./list/my-runs.js";
import open from "./list/open.js";
import {
  readTicketSpaces,
  ticketSpaces,
  whyNoTicketSpace,
  whyTicketUnread,
} from "./presenter/spaces.js";
import { setFilter } from "./filter.js";
import { STATE_MENU_FOOTER, stateItems } from "./operations/state.js";
import { blockerRows } from "./presenter/blockers.js";
import { actions, head } from "./presenter/head.js";
import { reads } from "./reads.js";
import { getStore } from "./store.js";

/** Whether a ticket has a comment of a type. @param {string} id @param {string} type */
const hasComment = (id, type) =>
  Boolean(
    getStore()
      .cached(id)
      ?.comments?.some((/** @type {any} */ c) => c.type === type),
  );

export function register() {
  // A ticket opens in the middle, never as a tab: the kind recognises leftover "<ID> <state>" tabs,
  // which a window task closes; it has no route.
  define("tab", "ticket", {
    match: /^([A-Z][A-Z0-9_]*-\d+) (\S+)$/, // group 1 = key, group 2 = the name's state part
  });
  define("route", "ticket.tree", { view: Tree }); // the block spaces in the sidebar
  define("route", "ticket.active-runs", { view: ActiveRuns }); // the block agents below it
  define("route", "ticket.context", { view: Context }); // the block detail-ticket
  define("route", "ticket.run", { view: RunHeader }); // the run header block "run-header" in the panel
  define("route", "ticket.run-bar", { view: RunBar }); // drawn in the modal, props.ticket
  define("route", "ticket.project-runs", { view: ProjectRuns });
  define("route", "ticket.status", { view: Status }); // the status block's item
  // window, cmd-K: centred by Herdr (mods get no window size). A window does not take the
  // keyboard, so Esc reaches the palette only once its field has it: on the first layout, after
  // 600 ms (ui/keyboard.js), on a press inside; a press outside closes it. Esc goes back a page (Herdr closes a dialog or popup
  // on Esc itself, before the mod could go back); the key keeps it one window
  define("route", "ticket.actions", {
    view: Actions,
    open: { kind: "window", key: "bakers.actions", width: 480, height: 622 },
  });
  define("route", "ticket.field-picker", {
    view: FieldPicker,
    open: { kind: "popup", width: 280 },
  }); // popup, props.ticket, props.field, props.base (ticket/fields.js)
  define("route", "ticket.filter", { view: FilterMenu, open: { kind: "popup", width: 240 } }); // props.kind: its values at once
  define("route", "ticket.active-filters", {
    view: ActiveFilters,
    open: { kind: "popup", width: FILTERS_WIDTH },
  });
  // the rows of the modal Spaces, which the runner module draws
  define("spaces.of", "ticket", {
    title: (/** @type {string} */ id) => id,
    rows: ticketSpaces,
    empty: whyNoTicketSpace,
    read: readTicketSpaces,
    failed: whyTicketUnread,
    // the tab that leads back; one that is there stays what it is
    opening: (/** @type {string} */ id) => noteOpen("ticket", id, "same"),
    controls: false,
  });
  define("status.item", "ticket", { order: 0, route: "ticket.status" });
  define("front.object", "ticket", {
    width: { weight: 2 }, // half beside the middle
    id: selectedTicket,
    label: (/** @type {string} */ id) => id,
    open: openTicket,
    select: selectTicket,
    head,
    actions,
  });
  define("layout.area", "ticket.run", runArea());
  // the tabs of its text; Plan and Summary only with such a comment, Testing only with ready-to-test
  for (const [order, id, label] of /** @type {const} */ ([
    [0, "description", "Description"],
    [1, "plan", "Plan"],
    [2, "summary", "Summary"],
  ]))
    define("left.tab", id, {
      of: "ticket",
      order,
      label: () => label,
      ...(order ? { shown: (/** @type {string} */ ticket) => hasComment(ticket, id) } : {}),
    });
  define("left.tab", "testing", {
    of: "ticket",
    order: 3,
    label: () => "Testing",
    shown: testable,
  });
  define("project.stats", "ticket", { open: openCount, dot: strongestDot });
  define("project.action", "new-ticket", {
    order: 0,
    label: "New ticket",
    keys: "cmd-shift-N",
    of: (/** @type {string} */ project) => ({
      action: ["form.open", "create", { project }],
      reason: null,
    }),
  });
  // the tabs beside the ticket; Run is the live terminal's block, else the earlier runs
  define("route", "ticket.runs", { view: Runs });
  define("route", "ticket.properties", { view: Properties });
  define("route", "ticket.comments", { view: Comments });
  define("route", "ticket.comment", {
    view: Comment,
    open: { kind: "dialog", width: 0.6, height: 0.8 },
  }); // props.ticket, props.comment
  define("side.tab", "run", {
    of: "ticket",
    order: 0,
    label: () => "Run",
    route: "ticket.runs",
    child: runChild,
  });
  define("side.tab", "properties", {
    of: "ticket",
    order: 1,
    label: () => "Properties",
    route: "ticket.properties",
  });
  define("side.tab", "comments", {
    of: "ticket",
    order: 2,
    label: () => "Comments",
    count: commentCount,
    route: "ticket.comments",
  });
  define("side.tab", "runs", {
    of: "project",
    order: 1,
    label: () => "Runs",
    count: runCount,
    route: "ticket.project-runs",
  });
  define("window.task", "ticket.refresh", windowTask());
  define("window.task", "ticket.leftover", { every: 1000, run: leftoverCloser() });
  define("reads", "ticket", reads); // what is stale is read in the window's tasks (core/stale.js)
  // a run that starts, ends or stops has its ticket read; a load past its deadline ends
  const watch = watchTask();
  define("window.task", "ticket.watch", { every: watch.every, run: () => watch.run() });
  // In this order in the actions palette.
  define("command", "goto", commands.goto);
  define("command", "new", commands.create);
  define("command", "tickets", commands.tickets);
  define("command", "filter", commands.filter);
  define("command", "active-filters", commands.active);
  define("command", "my-runs", commands.myRuns);
  define("command", "pinned", commands.pinned);
  define("command", "refresh", commands.refresh);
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
  define("action", "ticket.open", { run: (/** @type {string} */ id) => openTicket(id) });
  define("action", "ticket.execute", { lasts: true, run: execute });
  define("action", "ticket.large", { run: large });
  define("action", "ticket.pick", {
    run: (/** @type {string} */ ticket, /** @type {string} */ field, /** @type {any} */ base) =>
      openRoute("ticket.field-picker", { ticket, field, base }),
  });
  define("action", "ticket.blockers", {
    run: (/** @type {Parameters<typeof blockerRows>[0]} */ blockers) =>
      openMenu(blockerRows(blockers), { width: 360 }),
  });
  define("action", "ticket.classify", { run: classify });
  define("action", "ticket.labels", { run: labels });
  define("action", "ticket.refresh", { run: commands.refreshAll }); // what offers Retry
  define("action", "refresh.all", { run: commands.refreshAll }); // R in the open project
  define("action", "ticket.showAgent", { run: (/** @type {string} */ id) => showAgent(id) });
  define("action", "ticket.openRun", { run: (/** @type {string} */ id) => openRun(id) });
  define("action", "ticket.openActiveRun", {
    run: (/** @type {string} */ id, /** @type {string} */ address) => openRun(id, address),
  });
  define("action", "ticket.state", {
    run: (/** @type {string} */ id) =>
      openMenu(stateItems(id, getStore().cached(id)?.ticket?.state ?? ""), {
        footer: STATE_MENU_FOOTER,
        footerApi: true,
      }),
  });
  define("action", "ticket.move", {
    run: (/** @type {string} */ id) => openRoute("ticket.actions", { ticket: id, page: "move" }),
  });
  define("action", "ticket.filter", {
    run: (/** @type {Partial<import("./filter.js").Filter>} */ patch) => setFilter(patch),
  });
}
