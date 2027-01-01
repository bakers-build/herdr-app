// thread/form/delete: Delete a thread, asked first: nobody can take it back. What it leaves on the
// runner's machine is known from the list, so the question is whole in its first frame.
import { remove } from "../commands.js";
import { drop, projectOfThread, requestThreads, threadOf } from "../store.js";

/** What is said of the worktree its runner kept. @param {import("../model.js").Kept} kept */
function worktree(kept) {
  if (kept === "unknown") return ["Whether it left a worktree is not known here."];
  if (!kept) return [];
  return [`Its worktree stays on the runner's machine, in ${kept.path}: ${kept.reason}`];
}

/** @param {{ thread: string }} p */
export const deleteForm = ({ thread }) => {
  const project = projectOfThread(thread); // it is in none once it is gone
  const known = threadOf(thread);
  return {
    kind: "dialog",
    title: `Delete "${known?.title ?? "this thread"}"?`,
    text: [
      "Its conversation can no longer be resumed.",
      ...worktree(known ? known.kept : "unknown"),
    ].join(" "),
    fields: [],
    keep: "Keep it",
    submit: "Delete thread",
    submitFirst: true,
    keepSolid: true,
    steps: [{ run: () => remove(thread), failed: "Not deleted" }],
    after() {
      drop({ threads: [thread] });
      requestThreads(project);
    },
  };
};
