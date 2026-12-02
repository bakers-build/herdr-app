// ask/register: what the ask module contributes to the registry: the Asks screen, its sidebar row and its key
// commands.
import { define } from "../core/registry.js";
import { showAsks } from "./state.js";
import Asks from "./view/screen.js";
import { AsksItem } from "./view/side-item.js";

export function register() {
  define("route", "ask.screen", { view: Asks }); // the Asks block (layout props keep page: true)
  define("route", "ask.side-item", { view: AsksItem }); // the Bakery sidebar's Asks row
  define("side.item", "ask.side-item", { order: 0, route: "ask.side-item" });
  define("bakery.command", "asks", { run: () => showAsks() });
  define("bakery.command", "needs", { run: () => showAsks() });
}
