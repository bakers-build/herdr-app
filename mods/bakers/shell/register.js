// shell/register: what the shell contributes to the registry: its routes, the Files and Changes
// panel buttons, and what opens the overlay Manage bakers.
import { shared } from "herdr";
import { define } from "../core/registry.js";
import { openRoute } from "../core/router.js";
import Gear from "./view/gear.js";
import Manage from "./view/manage.js";
import Rail from "./view/rail.js";
import Status from "./view/status.js";
import Tabs from "./view/tabs.js";

/** @param {string} id */
const panelOn = (id) => {
  const on = /** @type {string[] | undefined} */ (shared("workspace.panels"));
  return (on ?? ["files", "changes"]).includes(id);
};

export function register() {
  define("route", "shell.rail", { view: Rail }); // block bakers-rail, 56 px
  define("route", "shell.tabs", { view: Tabs }); // block tabs, 40 px
  define("route", "shell.status", { view: Status }); // block bakers-status, beside Herdr's status
  // One window (key): opening it again shows the new choice in its place. A press outside does
  // not close it, and Esc reaches the overlay, which ends an edit first.
  define("route", "shell.manage", {
    view: Manage,
    open: { kind: "window", key: "bakers.manage", width: 0.8, height: 0.8 },
  });
  define("route", "shell.gear", { view: Gear });
  define("rail.item", "manage", { order: 10, bottom: true, route: "shell.gear" });
  define("action", "manage.open", {
    run: (/** @type {string} */ list, /** @type {string} */ id) =>
      openRoute("shell.manage", { ...(list ? { list } : {}), ...(id ? { id } : {}) }),
  });
  // keys.json: bakers.manage; a toast's click: bakers.manage:<uuid>
  define("command", "manage", {
    label: "Manage bakers",
    run: (/** @type {string} */ id) => openRoute("shell.manage", id ? { id } : {}),
  });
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
