// machine/register: what the machine module contributes to the registry: adding a machine
// to Herdr: the window tasks, the action, the question about the ssh config and cmd-K's rows for both.
import { define } from "../core/registry.js";
import { includeForm } from "./form/include.js";
import { addRows, includeRows } from "./presenter/add.js";
import { follow, request, serveAdds } from "./store.js";

export function register() {
  define("window.task", "machine.follow", { every: 1000, run: follow });
  define("window.task", "machine.adds", { every: 1000, run: serveAdds });
  define("action", "machine.add", { run: request });
  define("form", "machine-include", { build: includeForm });
  define("palette.rows", "machine.add", { rows: addRows });
  define("palette.rows", "machine.include", { rows: includeRows });
}
