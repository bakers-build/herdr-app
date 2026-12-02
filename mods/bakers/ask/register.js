// ask/register: what the ask module contributes to the registry: the Asks screen, its sidebar row, its key
// commands and the task that leaves the Asks screen once Asks are switched off.
import { define } from "../core/registry.js";
import { leaveAsks, showAsks } from "./state.js";
import Asks from "./view/screen.js";
import { AsksItem } from "./view/side-item.js";

export function register() {
  define("route", "ask.screen", { view: Asks }); // the Asks block (layout props keep page: true)
  define("route", "ask.side-item", { view: AsksItem }); // the Bakery sidebar's Asks row
  define("side.item", "ask.side-item", { order: 0, route: "ask.side-item" });
  define("bakery.command", "asks", { run: () => showAsks() });
  define("bakery.command", "needs", { run: () => showAsks() });
  define("bakery.task", "ask.gate", { every: 300, now: false, run: () => leaveAsks() });
}
