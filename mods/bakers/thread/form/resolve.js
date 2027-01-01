// thread/form/resolve: Resolve a thread, asked first: it stops the agent.
import { end } from "../commands.js";
import { projectOfThread, requestThreads, threadOf } from "../store.js";
import { lookAfter } from "../watch.js";

/** @param {{ thread: string }} p */
export const resolveForm = ({ thread }) => {
  const project = projectOfThread(thread); // another one may be open once it is resolved
  const known = threadOf(thread);
  return {
    kind: "dialog",
    title: `Resolve "${known?.title ?? "this thread"}"?`,
    text:
      known && !known.run
        ? "It has not run yet, so it cannot be reopened later."
        : "Its runner closes the terminal. You can reopen the thread later.",
    fields: [],
    keep: known?.state === "running" ? "Keep it running" : "Keep it",
    submit: "Resolve thread",
    submitFirst: true,
    keepSolid: true,
    steps: [{ run: () => end(thread), failed: "Not resolved" }],
    after() {
      requestThreads(project);
      lookAfter(thread, "resolved");
    },
  };
};
