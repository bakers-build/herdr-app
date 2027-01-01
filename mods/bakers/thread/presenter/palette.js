// thread/presenter/palette: cmd-K's row for the conversation of the project in front, which has no row
// under Threads.
import { front } from "../../core/front.js";
import { selectedProject } from "../../project/state.js";
import { mainThread } from "../main.js";

export function conversationRows() {
  const thread = front() === "project" ? mainThread(selectedProject()) : null;
  return thread
    ? [
        {
          key: "conversation-resolve",
          label: "Resolve conversation...",
          action: ["thread.resolve", thread.uuid],
        },
      ]
    : [];
}
