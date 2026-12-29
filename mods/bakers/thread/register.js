// thread/register: what the thread module contributes to the registry: the window task that reads
// the open project's threads, and their section in the open project.
import { define } from "../core/registry.js";
import { threadRow } from "./presenter/list.js";
import { whyNoNew } from "./rules.js";
import { requestThreads, serve, stateOf, threadsOf } from "./store.js";

export function register() {
  define("window.task", "thread.refresh", { every: 1000, run: () => serve() });
  define("manage.related", "project-threads", {
    of: "projects",
    label: "Threads",
    order: 1,
    rows: (/** @type {string} */ project) => threadsOf(project).map(threadRow),
    state: stateOf,
    tool: (/** @type {string} */ project) => ({
      label: "New thread",
      action: ["thread.new", project],
      reason: whyNoNew(project),
    }),
    open: (/** @type {string} */ uuid) => ["thread.open", uuid],
    retry: ["thread.refresh"],
  });
  define("action", "thread.refresh", { run: requestThreads });
}
