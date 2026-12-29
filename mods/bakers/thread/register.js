// thread/register: what the thread module contributes to the registry: the window task that reads
// the open project's threads, their section in the open project with its forms, and the bar of the
// modal that shows a thread's terminal.
import { perform } from "../core/actions.js";
import { define } from "../core/registry.js";
import { createForm } from "./form/create.js";
import { endForm } from "./form/end.js";
import { openThread, startThread } from "./operations/thread.js";
import { threadRow } from "./presenter/list.js";
import { whyNoNew } from "./rules.js";
import { requestThreads, serve, stateOf, threadsOf } from "./store.js";
import ThreadBar from "./view/bar.js";

export function register() {
  define("route", "thread.bar", { view: ThreadBar }); // drawn in the modal, props.thread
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
  define("form", "thread-create", { build: createForm });
  define("form", "thread-end", { build: endForm });
  define("action", "thread.open", { run: openThread });
  define("action", "thread.start", { run: startThread });
  define("action", "thread.end", {
    run: (/** @type {string} */ thread) => perform(["form.open", "thread-end", { thread }]),
  });
  define("action", "thread.refresh", { run: requestThreads });
  define("action", "thread.new", {
    run: (/** @type {string} */ project) => perform(["form.open", "thread-create", { project }]),
  });
}
