// shell/register: what the shell contributes to the registry: its routes, the Files and
// Changes panel buttons, and the Bakery's frame: its key commands, tasks, menu actions and settings dialog.
import { run, shared, setShared } from "herdr";
import { define } from "../core/registry.js";
import {
  KEY_REMOVE,
  activeTab,
  closeTab,
  loadSidebar,
  openTab,
  showAgent,
  showOverview,
  showScreen,
  showSettings,
  spaceTabs,
  syncScreen,
  toggleSidebar,
} from "./state.js";
import { loadConfig, pollUpdate } from "./store.js";
import { MenuView } from "./view/menu.js";
import { SettingsView } from "./view/settings.js";
import { SideView } from "./view/side.js";
import { TopView } from "./view/top.js";
import Rail from "./view/rail.js";
import Status from "./view/status.js";
import Tabs from "./view/tabs.js";

/** @param {string} id */
const panelOn = (id) => {
  const on = /** @type {string[] | undefined} */ (shared("workspace.panels"));
  return (on ?? ["files", "changes"]).includes(id);
};

// move-left / move-right: the shown tab one place along the bar, not past its ends.
/** @param {string} c */
function moveTab(c) {
  const tabs = spaceTabs(),
    tab = activeTab(),
    i = tabs.findIndex((x) => x.id === tab?.id);
  if (i < 0) return;
  const to = i + (c === "move-left" ? -1 : 1);
  if (to >= 0 && to < tabs.length)
    run("tab.move", {
      id: /** @type {import("herdr").TabInfo} */ (tab).id,
      index: tabs[to].index,
    });
}

// The settings file, read again each minute (someone may edit it), and the update check (pollUpdate
// asks the helper at most once an hour).
/** @param {import("gpui-kit").AsyncContext} cx */
const settings = async (cx) => {
  await loadConfig();
  await pollUpdate();
  cx.notify();
};

export function register() {
  define("route", "shell.rail", { view: Rail }); // block bakers-rail, 56 px
  define("route", "shell.tabs", { view: Tabs }); // block tabs, 40 px
  define("route", "shell.status", { view: Status }); // block bakers-status, beside Herdr's status
  define("tabs.panel", "files", {
    order: 0,
    label: "Files",
    bordered: false,
    enabled: () => panelOn("files"),
  });
  define("tabs.panel", "changes", {
    order: 1,
    label: "Changes",
    bordered: false,
    enabled: () => panelOn("changes"),
  });
  // The Bakery's frame (shell.top, the runtime owner, starts the tasks and runs the commands).
  define("route", "shell.top", { view: TopView }); // block top
  define("route", "shell.side", { view: SideView }); // block side; peekAtEdge opens it as a window
  define("route", "shell.menu", { view: MenuView, open: { kind: "popup", width: 220 } });
  define("route", "shell.settings", {
    view: SettingsView,
    open: { kind: "dialog", width: 760, height: 0.8 },
  });
  define("bakery.command", "sidebar", { run: () => toggleSidebar() });
  define("bakery.command", "overview", { run: () => showOverview() });
  define("bakery.command", "settings", { run: () => showSettings() });
  define("bakery.command", "close-tab", {
    run: () => {
      const tab = activeTab();
      if (tab) closeTab(tab.id);
    },
  });
  for (const c of ["move-left", "move-right"])
    define("bakery.command", c, { run: () => moveTab(c) });
  define("bakery.task", "shell.screen", {
    every: 300,
    now: false,
    run: (/** @type {any} */ _cx, /** @type {import("./state.js").Owner} */ owner) =>
      syncScreen(owner),
  });
  define("bakery.task", "shell.sidebar", {
    every: null,
    now: true,
    run: (/** @type {import("gpui-kit").Context} */ cx) =>
      cx.spawn(async (cx) => {
        await loadSidebar();
        cx.notify();
      }),
  });
  define("bakery.task", "shell.settings", {
    every: 60_000,
    now: true,
    run: (/** @type {import("gpui-kit").Context} */ cx) => cx.spawn(settings),
  });
  // The menu rows' actions (view/menu.js), each with its item's args.
  define("action", "shell.panes", { run: () => showScreen("tab") });
  define("action", "shell.chat", { run: () => showScreen("chat") });
  define("action", "shell.open-agent", {
    run: (/** @type {{ address: string }} */ a) => showAgent(a.address),
  });
  define("action", "shell.open-tab", {
    run: (/** @type {{ space: string, tab: string }} */ a) =>
      openTab(a.space, /** @type {import("herdr").TabInfo} */ ({ id: a.tab })),
  });
  // The chat shows a card that asks before anything is removed.
  define("action", "shell.remove-helper", {
    run: (/** @type {{ machine: string }} */ a) => {
      setShared(KEY_REMOVE, a.machine);
      return showScreen("chat");
    },
  });
  define("action", "shell.settings", { run: () => showSettings() });
  define("action", "shell.close-tab", {
    run: (/** @type {{ id: string }} */ a) => closeTab(a.id),
  });
}
