// thread/register: what the thread module contributes to the registry: how the
// open project's threads are read, the main thread in the middle, the tab Threads with its forms, and the
// bar of the modal that shows a thread's terminal.
import { perform } from "../core/actions.js";
import { define } from "../core/registry.js";
import { createForm } from "./form/create.js";
import { endForm } from "./form/end.js";
import { openThread, reopenThread, startThread } from "./operations/thread.js";
import { mainArea, rememberMain } from "./main.js";
import { startConversation } from "./operations/conversation.js";
import { conversationRows } from "./presenter/palette.js";
import { reads } from "./reads.js";
import { whyNoNew } from "./rules.js";
import { openStale, requestThreads } from "./store.js";
import ThreadBar from "./view/bar.js";
import MainThread from "./view/main.js";
import Threads, { threadCount } from "./view/threads.js";
import { watchTask } from "./watch.js";

export function register() {
  define("route", "thread.bar", { view: ThreadBar }); // drawn in the modal, props.thread
  define("reads", "thread", reads);
  // looks once a second whether the project in front is to be read; without a reason nothing is sent
  define("window.task", "thread.opened", {
    every: 1000,
    run() {
      openStale();
      rememberMain();
    },
  });
  const watch = watchTask();
  define("window.task", "thread.watch", { every: watch.every, run: () => watch.run() });
  define("route", "thread.main", { view: MainThread }); // the block thread-main in the middle
  define("route", "thread.list", { view: Threads });
  define("layout.area", "thread.main", mainArea());
  define("left.tab", "conversation", {
    of: "project",
    order: 0,
    label: () => "Conversation",
    child: "thread-stack",
  });
  define("project.action", "new-thread", {
    order: 1,
    label: "New thread",
    of: (/** @type {string} */ project) => ({
      action: ["thread.new", project],
      reason: whyNoNew(project),
    }),
  });
  define("side.tab", "threads", {
    of: "project",
    order: 0,
    label: () => "Threads",
    count: threadCount,
    route: "thread.list",
  });
  define("palette.rows", "thread.conversation", { rows: conversationRows });
  define("form", "thread-create", { build: createForm });
  define("form", "thread-end", { build: endForm });
  define("action", "thread.open", { run: openThread });
  define("action", "thread.converse", { run: startConversation }); // a runner chosen in the menu
  define("action", "thread.start", { run: startThread });
  define("action", "thread.reopen", { run: reopenThread, lasts: true }); // the menu closes at the choice
  define("action", "thread.end", {
    run: (/** @type {string} */ thread) => perform(["form.open", "thread-end", { thread }]),
  });
  define("action", "thread.refresh", { run: requestThreads });
  define("action", "thread.new", {
    run: (/** @type {string} */ project) => perform(["form.open", "thread-create", { project }]),
  });
}
