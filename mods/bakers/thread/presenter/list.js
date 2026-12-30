// thread/presenter/list: a thread as a row of the open project: its title, where it runs and its
// state, why it cannot be opened, and the buttons its owner has.
import { isMine, whyNotOpen } from "../rules.js";

/** Where a thread runs, in words. @param {import("../model.js").Thread} t */
export const runnerName = (t) =>
  t.runner === null ? "runner deleted" : (t.runnerLabel ?? "a runner you cannot see");

/** Its runner, state and where the agent works. @param {import("../model.js").Thread} t */
export const threadNote = (t) =>
  [runnerName(t), t.state, t.run?.runtime].filter(Boolean).join(" · ");

/** @param {import("../model.js").Thread} t @param {boolean} [main] whether it stands in the middle */
export function threadRow(t, main = false) {
  const tools = [];
  if (isMine(t)) {
    if (t.state === "new")
      tools.push({ id: "start", label: "Start", action: ["thread.start", t.uuid] });
    if (t.state !== "ended")
      tools.push({ id: "end", label: "End", action: ["thread.end", t.uuid] });
  }
  return {
    id: t.uuid,
    label: t.title,
    note: main ? `Main thread · ${threadNote(t)}` : threadNote(t),
    reason: whyNotOpen(t),
    tools,
  };
}
