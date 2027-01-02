// thread/view/bar (route thread.bar): the bar above a thread's terminal in the modal. Resolve
// is in the menu of the thread's row, so nobody resolves one meaning to close the modal. It lives as long as
// the overlay, so it holds Esc for it.
import { props } from "herdr";
import { holdEscape, releaseEscape } from "../../core/escape.js";
import { terminalBar } from "../../ui/components/terminal-bar.js";
import { runnerName } from "../presenter/list.js";
import { threadOf } from "../store.js";
import { threadTerminal } from "../terminal.js";

export default class ThreadBar {
  /** @type {string} */
  overlay = "";
  /** The terminal below it. @type {string | null} */
  address = null;

  /** @param {unknown} _props @param {import("gpui-kit").AsyncContext} cx */
  init(_props, cx) {
    const { thread, terminal, overlay } = props();
    this.overlay = overlay;
    this.address = terminal ?? threadTerminal(thread)?.address ?? null;
    holdEscape(cx, overlay);
  }

  /** @param {import("gpui-kit").AsyncContext} cx */
  close(cx) {
    releaseEscape(cx, this.overlay);
  }

  render() {
    const thread = threadOf(props().thread);
    return terminalBar({
      name: "thread",
      title: thread?.title ?? "Thread",
      where: thread ? [runnerName(thread), thread.run?.runtime].filter(Boolean).join(" · ") : null,
      goesOn: "the thread goes on",
      terminal: this.address,
    });
  }
}
