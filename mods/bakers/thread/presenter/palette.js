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
          key: "conversation-end",
          label: "End conversation...",
          action: ["thread.end", thread.uuid],
        },
      ]
    : [];
}
