// ask/register: what the ask module contributes to the registry: the Asks screen and its key commands.
import { define } from "../core/registry.js";
import { showAsks } from "./state.js";
import Asks from "./view/screen.js";

export function register() {
  define("route", "ask.screen", { view: Asks }); // the Asks block (layout props keep page: true)
  define("bakery.command", "asks", { run: () => showAsks() });
  define("bakery.command", "needs", { run: () => showAsks() });
}
