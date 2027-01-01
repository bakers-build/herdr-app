// thread/presenter/list: a thread as a row of the open project: where it runs, its title, why it cannot
// be opened, and the buttons its owner has.
import { machineOf } from "../../machine/state.js";
import { dotOf } from "../../run/presenter/dot.js";
import { statusOfRuns } from "../../run/state.js";
import { getRunners } from "../../runner/store.js";
import { isStartingThread, whyNotStarted } from "../operations/thread.js";
import { isMine, whyNotOpen } from "../rules.js";
import { reasonFor } from "../store.js";
import { threadTerminals } from "../terminal.js";

/** @typedef {import("../model.js").Thread} Thread */

/** Where a thread runs, in words. @param {Thread} t */
export const runnerName = (t) =>
  t.runner === null ? "runner deleted" : (t.runnerLabel ?? "a runner you cannot see");

/** Its runner, state and where the agent works. @param {Thread} t */
export const threadNote = (t) =>
  [runnerName(t), t.state, t.run?.runtime].filter(Boolean).join(" · ");

/** The machine it runs on; its runner's name while that is not known. @param {Thread} t */
const machineName = (t) => machineOf(getRunners().runner(t.runner)?.machine)?.name ?? runnerName(t);

/** The status of its run while the thread goes on. @param {Thread} t @param {string | null} why why it
 *  cannot be opened */
function threadDot(t, why) {
  if (t.state !== "running") return null;
  const now = Date.now();
  const status = statusOfRuns(t.run ? [t.run] : [], threadTerminals(t.uuid), now);
  return dotOf(status, now, why ?? "No live terminal");
}

/** @param {Thread} t */
function toolsOf(t) {
  if (!isMine(t) || t.state === "ended") return [];
  const starts = isStartingThread(t.uuid);
  return [
    { id: "end", label: "End", action: ["thread.end", t.uuid], hover: true },
    ...(t.state === "new"
      ? [
          {
            id: "start",
            label: starts ? "Starting…" : "Start",
            action: starts ? null : ["thread.start", t.uuid],
          },
        ]
      : []),
  ];
}

/** @param {Thread} t @returns {import("../../core/side.js").Row} */
export function threadRow(t) {
  const why = whyNotOpen(t);
  const running = t.state === "running";
  const ended = t.state === "ended";
  // one that does not run says its state in its line, in small letters; what may be a sentence stands below,
  // where it is not cut off
  const state = running ? (t.run?.runtime ?? "running") : ended ? "ended" : (why ?? t.state);
  const refused = t.state === "new" ? whyNotStarted(t.uuid) : null;
  const below = refused ? `Not started: ${refused}` : null;
  return {
    id: t.uuid,
    meta: [machineName(t), running ? state : state.charAt(0).toLowerCase() + state.slice(1)],
    title: t.title,
    dot: threadDot(t, why),
    reason: running ? why : ended ? reasonFor(t.uuid) : below,
    open: why ? null : ["thread.open", t.uuid],
    tools: toolsOf(t),
  };
}
