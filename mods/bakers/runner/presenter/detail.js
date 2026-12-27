// runner/presenter/detail: a runner in words, for its list row, its detail and the ticket.
import { getRunners, stopOverdue, whyNoStart, whyNoStop } from "../store.js";

/** @typedef {import("../model.js").Runner} Runner */

export const AUTOSTART_HINT =
  "With the bakers daemon, an offline runner starts within 30 seconds, and after each boot or login.";

/**
 * Whether a runner is online, what is under way, and the button for it. The ticket shows the same.
 * @param {string} uuid
 * @returns {{ text: string, tone: string, busy: string | null, error: string | null,
 *   kind: "start" | "stop", label: string, reason: string | null }}
 *   reason: why the button is off; null when it works
 */
export function runnerStatus(uuid) {
  const store = getRunners();
  const online = Boolean(store.runner(uuid)?.online);
  const job = store.job(uuid);
  const busy =
    job?.state !== "running"
      ? null
      : job.kind === "start"
        ? "Starting…"
        : "Stopping, it finishes its queued steps";
  const kind = online ? "stop" : "start";
  return {
    text: online ? "Online" : "Offline",
    tone: online ? "done" : "muted",
    busy,
    error: job?.state === "failed" ? `Could not ${job.kind}: ${job.error}` : null,
    kind,
    label: online ? "Stop runner" : "Start runner",
    reason: (stopOverdue(uuid) ? null : busy) ?? (online ? whyNoStop(uuid) : whyNoStart(uuid)),
  };
}

/** A runner as a row. @param {Runner} r */
export function runnerRow(r) {
  const job = getRunners().job(r.uuid);
  const note =
    job?.state === "running"
      ? job.kind === "start"
        ? "starting"
        : "stopping"
      : r.online
        ? "online"
        : "offline";
  return { id: r.uuid, label: r.label, note };
}

const LOSS = "cannot push or use the bakers tools until the runner runs again.";

/**
 * What stopping does, naming the tickets with an active run.
 * @param {{ runs: { ticket: string }[] | null, error: string | null }} ask runs: null while read
 */
export function stopText({ runs, error }) {
  if (error)
    return `Its active runs could not be read: ${error}. Agents that are running now keep running but ${LOSS} No new ticket is picked up.`;
  if (!runs) return "Reading its active runs…";
  if (!runs.length)
    return "No run is active. No new ticket is picked up until the runner runs again.";
  const names = runs.map((r) => r.ticket).join(", ");
  return runs.length === 1
    ? `1 run is active: ${names}. Its agent keeps running but ${LOSS} No new ticket is picked up.`
    : `${runs.length} runs are active: ${names}. Their agents keep running but ${LOSS} No new ticket is picked up.`;
}
