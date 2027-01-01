// thread/register: what the thread module contributes to the registry: how the
// open project's threads are read, the main thread in the middle, the tab Threads with its forms, and the
// bar of the modal that shows a thread's terminal.
import { perform } from "../core/actions.js";
import { define } from "../core/registry.js";
import { createForm } from "./form/create.js";
import { deleteForm } from "./form/delete.js";
import { resolveForm } from "./form/resolve.js";
import { openThread, reopenThread, startThread } from "./operations/thread.js";
import { mainArea, rememberMain } from "./main.js";
import { startConversation } from "./operations/conversation.js";
import { threadCount, toggleGroup } from "./presenter/groups.js";
import { threadMenu, waitsForClose } from "./presenter/menu.js";
import { conversationRows } from "./presenter/palette.js";
import { reads } from "./reads.js";
import { isMine, whyNoNew } from "./rules.js";
import { openStale, projectOfThread, requestThreads, threadOf } from "./store.js";
import { openMenu } from "../ui/components/menu.js";
import ThreadBar from "./view/bar.js";
import MainThread from "./view/main.js";
import Threads from "./view/threads.js";
import { watchTask } from "./watch.js";

/** Opens the menu of one of the user's own threads. An item that waits for its run to be closed may be off
 *  because of an old read, so the threads are asked for. @param {string} uuid
 *  @param {{ x: number, y: number } | null} [at] where, when a key opens it; else at the pointer */
function openThreadMenu(uuid, at = null) {
  const thread = threadOf(uuid);
  if (!thread || !isMine(thread)) return;
  if (waitsForClose(thread)) requestThreads(projectOfThread(uuid));
  openMenu(threadMenu(thread), { at });
}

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
  define("form", "thread-resolve", { build: resolveForm });
  define("form", "thread-delete", { build: deleteForm });
  define("action", "thread.open", { run: openThread });
  define("action", "thread.converse", { run: startConversation }); // a runner chosen in the menu
  define("action", "thread.start", { run: startThread });
  define("action", "thread.reopen", { run: reopenThread, lasts: true }); // the menu closes at the choice
  define("action", "thread.group", { run: toggleGroup });
  define("action", "thread.menu", { run: openThreadMenu });
  define("action", "thread.resolve", {
    run: (/** @type {string} */ thread) => perform(["form.open", "thread-resolve", { thread }]),
  });
  define("action", "thread.delete", {
    run: (/** @type {string} */ thread) => perform(["form.open", "thread-delete", { thread }]),
  });
  define("action", "thread.refresh", { run: requestThreads });
  define("action", "thread.new", {
    run: (/** @type {string} */ project) => perform(["form.open", "thread-create", { project }]),
  });
}
