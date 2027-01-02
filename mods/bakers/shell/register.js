// shell/register: what the shell contributes to the registry: its routes and the Files and Changes
// panel buttons, Herdr's spaces and terminals in cmd-K, and the window tasks that keep the layout to what is in front.
import { shared } from "herdr";
import { syncAreas } from "../core/areas.js";
import { lookBack } from "../core/back.js";
import { followTerminals, objectInFront, syncHead, syncWidth } from "../core/front.js";
import { tick } from "../core/keyboard.js";
import { syncLeft } from "../core/left.js";
import { define } from "../core/registry.js";
import { menuOf, syncSide } from "../core/side.js";
import { follow } from "../core/signal.js";
import { serve, serveIn } from "../core/stale.js";
import { openActions } from "../ui/components/actions-button.js";
import { syncFoot } from "./foot.js";
import { showSpaceTab, spaceRows } from "./palette.js";
import Head from "./view/head.js";
import LeftTabs from "./view/left.js";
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
  define("route", "shell.head", { view: Head }); // block detail-head, 71 px
  define("route", "shell.left", { view: LeftTabs }); // blocks project-tabs and ticket-tabs, 36 px
  define("route", "shell.side", { view: SideTabs }); // block side-tabs, 36 px
  define("route", "shell.side-body", { view: SideBody }); // the panel's child "side"
  define("palette.rows", "shell.spaces", { group: "Spaces and terminals", rows: spaceRows });
  define("action", "terminals.show", { run: showSpaceTab });
  const openMenu = () => void openActions(menuOf());
  define("command", "menu", { label: "Actions...", run: openMenu });
  define("action", "object.actions", { run: openMenu }); // the key A of the tree and the details
  define("window.task", "shell.front", {
    every: 250,
    run: () => {
      followTerminals();
      syncHead();
      tick(objectInFront());
      syncWidth();
      syncSide();
      syncLeft();
      syncFoot();
    },
  });
  // reads what was noted as stale; it only looks, no request goes out by the clock
  define("window.task", "shell.reads", { every: 250, run: () => void serve() });
  define("window.task", "shell.back", { every: 250, run: () => lookBack() });
  // an entry or a full read does not wait for that look
  define("window.task", "shell.asked", {
    run: (/** @type {import("gpui-kit").AsyncContext} */ cx) => {
      follow(cx, serveIn);
      serveIn(cx);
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
