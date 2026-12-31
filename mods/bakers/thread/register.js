// thread/register: what the thread module contributes to the registry: the window task that reads
// the open project's threads, the main thread in the middle, the tab Threads with its forms, and the
// bar of the modal that shows a thread's terminal.
import { perform } from "../core/actions.js";
import { define } from "../core/registry.js";
import { createForm } from "./form/create.js";
import { endForm } from "./form/end.js";
import { openThread, startThread } from "./operations/thread.js";
import { focusMain, mainArea } from "./main.js";
import { startConversation } from "./operations/conversation.js";
import { requestThreads, serve } from "./store.js";
import ThreadBar from "./view/bar.js";
import MainThread from "./view/main.js";
import Threads from "./view/threads.js";
import { watchTask } from "./watch.js";

export function register() {
  define("route", "thread.bar", { view: ThreadBar }); // drawn in the modal, props.thread
  define("window.task", "thread.refresh", { every: 1000, run: () => serve() });
  const watch = watchTask();
  define("window.task", "thread.watch", { every: watch.every, run: () => watch.run() });
  define("route", "thread.main", { view: MainThread }); // the block thread-main in the middle
  define("route", "thread.list", { view: Threads });
  define("layout.area", "thread.main", mainArea());
  define("side.tab", "threads", {
    of: "project",
    order: 0,
    label: () => "Threads",
    route: "thread.list",
  });
  define("form", "thread-create", { build: createForm });
  define("form", "thread-end", { build: endForm });
  define("action", "thread.open", { run: openThread });
  define("action", "thread.focus", { run: focusMain });
  define("action", "thread.converse", { run: startConversation }); // a runner chosen in the menu
  define("action", "thread.start", { run: startThread });
  define("action", "thread.end", {
    run: (/** @type {string} */ thread) => perform(["form.open", "thread-end", { thread }]),
  });
  define("action", "thread.refresh", { run: requestThreads });
  define("action", "thread.new", {
    run: (/** @type {string} */ project) => perform(["form.open", "thread-create", { project }]),
  });
}
