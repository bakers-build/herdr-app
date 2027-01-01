// thread/view/main (route thread.main, the block thread-main): what stands in the middle while the
// project's main thread has no live terminal here: why, and Start for a new one; or, without a main
// thread, Start conversation. The terminal itself is a block of the layout beside it (thread/main.js).
import { div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { classify } from "../../core/errors.js";
import { front } from "../../core/front.js";
import { follow, lasting, poll } from "../../core/signal.js";
import { selectedProject } from "../../project/state.js";
import { button } from "../../ui/components/button.js";
import { openMenu } from "../../ui/components/menu.js";
import { failureView, loading } from "../../ui/components/state.js";
import { space, tokens, type } from "../../ui/theme.js";
import { focusMain, mainRefused, mainThread } from "../main.js";
import {
  conversationsWait,
  isStarting,
  sendConversations,
  startConversation,
} from "../operations/conversation.js";
import { isStartingThread, startThread, whyNotStarted } from "../operations/thread.js";
import { threadNote } from "../presenter/list.js";
import { offeredRunners, ONLY_READS, whyNoNew, whyNotOpen } from "../rules.js";
import { requestThreads, stateOf } from "../store.js";

const REFUSED = "Herdr could not show its terminal";

/** Starts one on the user's runner of the project; asks which when there are several.
 *  @param {string} project */
function converse(project) {
  if (isStarting(project)) return;
  const [first, ...more] = offeredRunners(project);
  if (!more.length) return first && startConversation(project, first.uuid);
  openMenu(
    [first, ...more].map((r) => ({
      label: r.label,
      action: ["thread.converse", project, r.uuid],
      ...(r.online ? {} : { hint: "offline" }),
    })),
  );
}

export default class MainThread {
  /** @param {unknown} _props @param {import("gpui-kit").AsyncContext} cx */
  init(_props, cx) {
    follow(cx, (cx) => {
      if (conversationsWait()) lasting(cx, () => void sendConversations());
    });
    poll(cx, () => {
      const project = selectedProject();
      if (!project || front() !== "project") return null;
      const thread = mainThread(project);
      const { loaded, error } = stateOf(project);
      return [
        thread && [thread.uuid, thread.title, threadNote(thread), whyNotOpen(thread)],
        loaded,
        classify(error)?.message,
        whyNoNew(project),
        isStarting(project),
        thread && isStartingThread(thread.uuid),
      ];
    });
  }

  /** @param {import("../model.js").Thread} thread */
  thread(thread) {
    const t = tokens();
    const muted = (/** @type {string} */ text) => div().text_color(t.muted).child(text);
    const why = whyNotOpen(thread);
    const again = why === null && mainRefused();
    const starts = isStartingThread(thread.uuid);
    const refused = thread.state === "new" ? whyNotStarted(thread.uuid) : null;
    return [
      div().map(type.item_title).child(thread.title),
      muted(threadNote(thread)),
      muted(why ?? (again ? REFUSED : "Its terminal opens…")),
      ...(refused ? [muted(refused)] : []),
      ...(again ? [button("thread-main-again", "Try again", () => focusMain(thread.uuid))] : []),
      ...(thread.state === "new"
        ? [
            button(
              "thread-main-start",
              starts ? "Starting…" : "Start",
              () => void startThread(thread.uuid),
              { disabled: starts },
            ),
          ]
        : []),
    ];
  }

  /** @param {string} project */
  none(project) {
    const t = tokens();
    const { loaded, error } = stateOf(project);
    const failure = classify(error);
    if (failure) return [failureView(failure, () => requestThreads())];
    if (!loaded) return [loading("Loading…")];
    const reason = whyNoNew(project);
    const busy = isStarting(project);
    return [
      button(
        "thread-main-new",
        busy ? "Starting…" : "Start conversation",
        () => converse(project),
        { primary: true, disabled: busy || reason !== null, reason: reason ?? "" },
      ),
      div()
        .map(type.meta)
        .text_color(t.muted)
        .child(reason ?? ONLY_READS),
    ];
  }

  render() {
    const t = tokens();
    const project = selectedProject();
    const thread = mainThread(project);
    return v_flex()
      .id("thread-main")
      .size_full()
      .p(space.stack)
      .gap(space.inline)
      .items_center()
      .justify_center()
      .bg(t.surface)
      .map(type.body)
      .text_color(t.foreground)
      .children(thread ? this.thread(thread) : project ? this.none(project) : []);
  }
}
