// thread/watch: when a thread's terminal starts, ends or its agent stops working (core/watch.js), what
// changed is asked for: the agent may have written anything. Once a second, local data, no request.
// The server may learn of a start or an end a moment later, and a runner on another computer
// signals nothing here: while the thread known does not fit the event, the open project's threads are
// asked for again 3 s and 10 s after it, then never.
import { machines, terminals } from "herdr";
import { front } from "../core/front.js";
import { invalidate, written } from "../core/stale.js";
import { observe } from "../core/watch.js";
import { selectedProject } from "../project/state.js";
import { threadOf } from "./store.js";

/** When the threads are asked for again after an event the server contradicts, in ms. */
const AGAIN = [3000, 10_000];

/** @typedef {import("../core/watch.js").Event} Event an event's id is its thread's */

/** @type {import("../core/watch.js").Seen | null} */
let seen = null;
/** @type {(Event & { due: number[] })[]} the starts and ends to look after, one per thread */
let checks = [];

export function _resetForTests() {
  seen = null;
  checks = [];
}

/** Whether the thread known says otherwise than its terminal. @param {Event} event */
const contradicted = ({ id, kind }) => (threadOf(id)?.state === "running") !== (kind === "started");

/** Asks for the threads again where that is due. @param {number} now */
function readAgain(now) {
  checks = checks.filter((check) => {
    const later = check.due.filter((at) => at > now);
    if (later.length === check.due.length) return true;
    check.due = later;
    if (!contradicted(check)) return false;
    const project = selectedProject();
    if (project && front() === "project") invalidate("threads", project);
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
      for (const event of look.events) {
        if (event.kind === "stopped") continue;
        checks = checks.filter((c) => c.id !== event.id);
        checks.push({ ...event, due: AGAIN.map((ms) => now + ms) });
      }
      readAgain(now);
    },
  };
}
