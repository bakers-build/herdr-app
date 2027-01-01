// thread/form/end: End a thread, asked first: it is final, and it stops the agent.
import { end } from "../commands.js";
import { projectOfThread, requestThreads, threadOf } from "../store.js";

/** @param {{ thread: string }} p */
export const endForm = ({ thread }) => {
  const project = projectOfThread(thread); // another one may be open once it ended
  return {
    kind: "dialog",
    title: `End "${threadOf(thread)?.title ?? "this thread"}"?`,
    text: "Its runner closes the terminal. An ended thread cannot start again.",
    fields: [],
    keep: "Keep it running",
    submit: "End thread",
    submitFirst: true,
    keepSolid: true,
    steps: [{ run: () => end(thread), failed: "Not ended" }],
    after: () => requestThreads(project),
  };
};
