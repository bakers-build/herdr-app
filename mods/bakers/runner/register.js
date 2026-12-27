// runner/register: what the runner module contributes to the registry: the window tasks that load
// the runners and machines and run the starts and stops.
import { define } from "../core/registry.js";
import { load, serveJobs, serveRequested } from "./store.js";

export function register() {
  define("window.task", "runner.load", { every: 60000, run: load });
  define("window.task", "runner.requested", { every: 1000, run: serveRequested });
  define("window.task", "runner.jobs", { every: 1000, run: serveJobs });
}
