// thread/store: the open project's threads in memory, shared by every copy of the mod. The window
// task (serve) reads them while the panel shows the project: at once when it was just selected,
// opened again or asked for (requestThreads), else every few seconds while a thread waits or runs
// and more rarely otherwise. A failed read keeps the rows. With them come the labels a new thread
// may carry and, once each, why a thread failed.
import { shared } from "herdr";
import { panelShows } from "../core/herdr.js";
import {
  LOAD_TIMEOUT_MS,
  offline,
  projectError,
  selectedProject,
  workspaceOf,
} from "../project/state.js";
import { reasonOf } from "./commands.js";
import { listLabels, listThreads } from "./repository.js";

/** @typedef {import("./model.js").Thread} Thread */
/**
 * @typedef {{ threads: Thread[], loaded: boolean, error: any, seq: number, last: number | null,
 *   started: number | null }} Entry
 *   seq: its newest read, an older answer is dropped; last: when that began; started: the same
 *   while it is open
 * @typedef {{ labels: string[], error: any, loaded: boolean, seq: number, due: boolean }} Labels
 * @typedef {{ state: "asking" | "read" | "failed", text: string | null, at: number }} Reason
 */

const LIVE_MS = 5000;
const IDLE_MS = 30_000;
/** How many reasons are asked for at once: each is a process. */
const REASONS = 3;
/** Longer than the command's own timeout: the copy that asked is gone and never answers. */
const REASON_MS = 60_000;

/** @type {Map<string, Entry>} by project */
let entries = new Map();
/** @type {Map<string, Labels>} by project */
let labels = new Map();
/** @type {Map<string, Reason>} by thread */
let reasons = new Map();
let requested = false;
/** @type {string | null} the project last served and when it was opened */
let current = null;

export function _resetForTests() {
  entries = new Map();
  labels = new Map();
  reasons = new Map();
  requested = false;
  current = null;
}

/** @param {string} project @returns {Thread[]} */
export const threadsOf = (project) => entries.get(project)?.threads ?? [];

/** @param {string} uuid @returns {Thread | null} */
export function threadOf(uuid) {
  for (const { threads } of entries.values()) {
    const t = threads.find((t) => t.uuid === uuid);
    if (t) return t;
  }
  return null;
}

/** Whether the threads were read, and why the last read failed. @param {string} project */
export function stateOf(project) {
  const { loaded, error } = entries.get(project) ?? { loaded: false, error: null };
  return { loaded, error };
}

/** Why a thread failed; null when it did not, bakers has no reason, or it is not read yet.
 *  @param {string} uuid */
export const reasonFor = (uuid) => reasons.get(uuid)?.text ?? null;

/** The labels a new thread of the project may carry. @param {string} project
 *  @returns {{ labels: string[], error: any, loaded: boolean }} */
export function labelsOf(project) {
  const l = labels.get(project);
  // Without the project list nobody knows its workspace.
  if (!l) return { labels: [], error: projectError(), loaded: false };
  return { labels: l.labels, error: l.error, loaded: l.loaded };
}

/** Asks for a read of the open project's threads and labels, and again for the reasons that could
 *  not be read; the window task does it. */
export function requestThreads() {
  requested = true;
}

/** Asks why the project's failed threads failed, a few at a time. @param {string} project
 *  @returns {Promise<void>} */
async function askReasons(project) {
  const asking = [...reasons.values()].filter(
    (r) => r.state === "asking" && Date.now() - r.at < REASON_MS,
  ).length;
  const next = threadsOf(project)
    .filter((t) => t.state === "ended" && t.run?.state === "failed" && !reasons.has(t.uuid))
    .slice(0, REASONS - asking);
  await Promise.all(
    next.map(async ({ uuid }) => {
      /** @type {Reason} */
      const mine = { state: "asking", text: null, at: Date.now() };
      reasons.set(uuid, mine);
      try {
        mine.text = await reasonOf(uuid);
        mine.state = "read";
      } catch {
        mine.state = "failed"; // the thread reads "Ended"
      }
      await askReasons(project);
    }),
  );
}

/** Reads the labels unless they were read. @param {string} project */
async function readLabels(project) {
  const workspace = workspaceOf(project);
  if (!workspace) return;
  const l = labels.get(project) ?? { labels: [], error: null, loaded: false, seq: 0, due: true };
  labels.set(project, l);
  if (!l.due) return;
  l.due = false;
  const seq = ++l.seq;
  try {
    const found = await listLabels(workspace);
    if (seq === l.seq) Object.assign(l, { labels: found, error: null, loaded: true });
  } catch (e) {
    if (seq === l.seq) l.error = e;
  }
}

/** @param {string} project @param {Entry} entry @param {number} now */
async function readThreads(project, entry, now) {
  const seq = ++entry.seq;
  entry.last = now;
  entry.started = now;
  try {
    const threads = await listThreads(project);
    if (seq !== entry.seq) return;
    Object.assign(entry, { threads, loaded: true, error: null });
  } catch (e) {
    if (seq !== entry.seq) return;
    entry.error = e;
  }
  entry.started = null;
  await askReasons(project);
}

/** The window task: reads what is due for the project the panel shows, one read of its threads at
 *  a time; a read open for LOAD_TIMEOUT_MS has failed (a late answer still counts).
 *  @param {number} [now] */
export async function serve(now = Date.now()) {
  const project = selectedProject();
  if (!project || !panelShows("project")) return;
  const entry = entries.get(project) ?? {
    threads: [],
    loaded: false,
    error: null,
    seq: 0,
    last: null,
    started: null,
  };
  entries.set(project, entry);
  if (entry.started !== null && now - entry.started >= LOAD_TIMEOUT_MS) {
    entry.started = null;
    entry.last = now;
    entry.error = offline("threads");
  }
  const key = `${project}|${shared("bakers.projectAt") ?? ""}`;
  const asked = requested || key !== current;
  const busy = entry.threads.some((t) => t.state === "waiting" || t.state === "running");
  const due = entry.last === null || now - entry.last >= (busy ? LIVE_MS : IDLE_MS);
  if (entry.started !== null || !(asked || due)) return void (await readLabels(project));
  current = key;
  if (requested) {
    requested = false;
    const l = labels.get(project);
    if (l) l.due = true;
    for (const [uuid, r] of reasons) if (r.state === "failed") reasons.delete(uuid);
  }
  await Promise.all([readThreads(project, entry, now), readLabels(project)]);
}
