// ask/register: what the ask module contributes to the registry: the Asks key commands.
import { define } from "../core/registry.js";
import { showAsks } from "./state.js";

export function register() {
  define("bakery.command", "asks", { run: () => showAsks() });
  define("bakery.command", "needs", { run: () => showAsks() });
}
