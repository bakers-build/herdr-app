// run/register: what the run module contributes to the registry: the window task that tells the views when
// the status of a run changes, and that the read of a log got no answer.
import { define } from "../core/registry.js";
import { look } from "./state.js";
import { expireLogs } from "./store.js";

export function register() {
  // local data, no request; the ten minutes end without a word from Herdr
  define("window.task", "run.watch", {
    every: 500,
    run: () => {
      look();
      expireLogs();
    },
  });
}
