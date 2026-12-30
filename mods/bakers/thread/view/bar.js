// thread/view/bar (route thread.bar): the bar above a thread's terminal in the modal. Ending a thread
// is on its row, so nobody ends one meaning to close it.
import { props } from "herdr";
import { terminalBar } from "../../ui/components/terminal-bar.js";
import { runnerName } from "../presenter/list.js";
import { threadOf } from "../store.js";

export default class ThreadBar {
  render() {
    const thread = threadOf(props().thread);
    return terminalBar({
      name: "thread",
      title: thread?.title ?? "Thread",
      where: thread ? [runnerName(thread), thread.run?.runtime].filter(Boolean).join(" · ") : null,
    });
  }
}
