// thread/presenter/list: a thread as a row of the open project: where it runs, its title, why it cannot
// be opened, and the buttons its owner has.
import { machineOf } from "../../machine/state.js";
import { getRunners } from "../../runner/store.js";
import { outcomeOf } from "../model.js";
import {
  isReopening,
  isStartingThread,
  whyNotReopened,
  whyNotStarted,
} from "../operations/thread.js";
import { isMine, whyEnded, whyNotOpen } from "../rules.js";
import { threadTerminal } from "../terminal.js";

/** @typedef {import("../model.js").Thread} Thread */

/** Where a thread runs, in words. @param {Thread} t */
export const runnerName = (t) =>
  t.runner === null ? "runner deleted" : (t.runnerLabel ?? "a runner you cannot see");

/** Its runner, state and where the agent works. @param {Thread} t */
export const threadNote = (t) =>
  [runnerName(t), t.state, t.run?.runtime].filter(Boolean).join(" · ");

/** The machine it runs on; its runner's name while that is not known. @param {Thread} t */
const machineName = (t) => machineOf(getRunners().runner(t.runner)?.machine)?.name ?? runnerName(t);

/** @param {Thread} t @returns {import("../../core/side.js").RowDot | null} */
function dotOf(t) {
  if (t.state !== "running") return null;
  return threadTerminal(t.uuid)?.status === "blocked"
    ? { state: "attention", title: "Waits for you" }
    : { state: "running", title: "Run running" };
}

/** @param {Thread} t */
function toolsOf(t) {
  if (!isMine(t)) return [];
  const starts = isStartingThread(t.uuid);
  return [
    { id: "menu", label: "...", action: ["thread.menu", t.uuid], hover: true },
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

/** Its state in the row's line, in small letters, and what may be a sentence and stands below, where it is not
 *  cut off. @param {Thread} t @param {string | null} why it cannot be opened
 *  @returns {{ state: string, below: string | null }} */
function stateOf(t, why) {
  if (t.state === "running") return { state: t.run?.runtime ?? "running", below: why };
  const outcome = outcomeOf(t);
  if (outcome) {
    if (isReopening(t.uuid)) return { state: "reopening…", below: null };
    const refused = whyNotReopened(t.uuid);
    return { state: outcome, below: refused ? `Not reopened: ${refused}` : whyEnded(t) };
  }
  const refused = whyNotStarted(t.uuid);
  const state = why ?? t.state;
  return {
    state: state.charAt(0).toLowerCase() + state.slice(1),
    below: refused ? `Not started: ${refused}` : null,
  };
}

/** @param {Thread} t @returns {import("../../core/side.js").Row} */
export function threadRow(t) {
  const why = whyNotOpen(t);
  const { state, below } = stateOf(t, why);
  return {
    id: t.uuid,
    meta: [machineName(t), state],
    title: t.title,
    dot: dotOf(t),
    reason: below,
    open: why ? null : ["thread.open", t.uuid],
    tools: toolsOf(t),
  };
}
