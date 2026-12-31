// shell/register: what the shell contributes to the registry: its routes and the Files and Changes
// panel buttons, Herdr's spaces and terminals in cmd-K, and the window tasks that keep the layout to what is in front.
import { shared } from "herdr";
import { syncAreas } from "../core/areas.js";
import { followTerminals, objectInFront, syncWidth } from "../core/front.js";
import { tick } from "../core/keyboard.js";
import { define } from "../core/registry.js";
import { syncSide } from "../core/side.js";
import { showSpaceTab, spaceRows } from "./palette.js";
import { SideBody, SideTabs } from "./view/side.js";
import Status from "./view/status.js";
import Tabs from "./view/tabs.js";

/** @param {string} id */
const panelOn = (id) => {
  const on = /** @type {string[] | undefined} */ (shared("workspace.panels"));
  return (on ?? ["files", "changes"]).includes(id);
};

export function register() {
  define("route", "shell.tabs", { view: Tabs }); // block tabs, 40 px
  define("route", "shell.status", { view: Status }); // block bakers-status, beside Herdr's status
  define("route", "shell.side", { view: SideTabs }); // block side-tabs, 36 px
  define("route", "shell.side-body", { view: SideBody }); // the panel's child "side"
  define("palette.rows", "shell.spaces", { group: "Spaces and terminals", rows: spaceRows });
  define("action", "terminals.show", { run: showSpaceTab });
  define("window.task", "shell.front", {
    every: 250,
    run: () => {
      followTerminals();
      tick(objectInFront());
      syncWidth();
      syncSide();
    },
  });
  define("window.task", "shell.areas", { every: 1000, run: () => syncAreas() });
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
}
