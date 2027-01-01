// thread/watch: when a thread's terminal starts, ends or its agent stops working (core/watch.js), what
// changed is asked for: the agent may have written anything. Once a second, local data, no request.
// The server may learn of a start or an end a moment later, and a runner on another computer
// signals nothing here: while the thread known does not fit the event, its project's threads are
// asked for again 3 s and 10 s after it, then never; while something else is in front they are read once
// the project is opened again. So they are after a thread was resolved, until its run
// is closed, and, for up to a minute, after one was reopened: what fails on the runner has no terminal.
import { machines, terminals } from "herdr";
import { front } from "../core/front.js";
import { invalidate, written } from "../core/stale.js";
import { observe } from "../core/watch.js";
import { selectedProject } from "../project/state.js";
import { projectOfThread, readLater, threadOf } from "./store.js";
import { threadTerminal } from "./terminal.js";

/** When the threads are asked for again after an event the server contradicts, in ms. */
const AGAIN = [3000, 10_000];
/** And after a thread was reopened: its runner may take its time to claim it. */
const REOPENED = [...AGAIN, 30_000, 60_000];

/** @typedef {{ id: string, kind: "started" | "ended" | "resolved" | "reopened", run: string | null,
 *   due: number[] }} Check id: its thread's; run: the thread's newest run when it began */

/** @type {import("../core/watch.js").Seen | null} */
let seen = null;
/** @type {Check[]} what to look after, one per thread */
let checks = [];

export function _resetForTests() {
  seen = null;
  checks = [];
}

/** Whether the thread known does not fit yet what happened. @param {Check} check */
function unsettled({ id, kind, run }) {
  const thread = threadOf(id);
  const state = thread?.state;
  if (kind === "started") return state !== "running";
  if (kind !== "reopened") return state === "running" || thread?.run?.closed === false;
  // ended with the run it had: the list does not know of the reopening yet
  if (state === "ended") return thread?.run?.uuid === run;
  return state === "waiting" || (state === "running" && !threadTerminal(id));
}

/** Looks after a thread from now on. @param {string} id @param {Check["kind"]} kind @param {number} [now] */
export function lookAfter(id, kind, now = Date.now()) {
  const due = (kind === "reopened" ? REOPENED : AGAIN).map((ms) => now + ms);
  checks = checks.filter((c) => c.id !== id);
  checks.push({ id, kind, run: threadOf(id)?.run?.uuid ?? null, due });
}

/** Asks for the threads again where that is due. @param {number} now */
function readAgain(now) {
  checks = checks.filter((check) => {
    const later = check.due.filter((at) => at > now);
    if (later.length === check.due.length) return true;
    check.due = later;
    if (!unsettled(check)) return false;
    const shown = front() === "project" ? selectedProject() : null;
    const project = projectOfThread(check.id) ?? shown; // one not listed yet may be the shown project's
    if (project && project === shown) invalidate("threads", project);
    else if (project) readLater(project);
    return later.length > 0;
  });
}

/** The window task. */
export function watchTask() {
  return {
    every: 1000,
    async run(now = Date.now()) {
      const look = observe(seen, terminals(), machines(), "bakers.thread");
      seen = look.seen;
      if (look.events.length) written();
      for (const { id, kind } of look.events) if (kind !== "stopped") lookAfter(id, kind, now);
      readAgain(now);
    },
  };
}
