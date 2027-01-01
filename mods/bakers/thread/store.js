// thread/store: the open project's threads in memory, shared by every copy of the mod. They are read when
// something is stale (core/stale.js, reads.js), never by the clock: after a signal what changed since the
// server's newest known change, the first time and on Refresh all of them. A project not in front is
// marked stale and read when it is opened (openStale). A failed read keeps the rows. With the threads
// come the labels a new one may carry and, once each, why a thread failed.
import { shared } from "herdr";
import { front } from "../core/front.js";
import { signal } from "../core/signal.js";
import { invalidate } from "../core/stale.js";
import {
  LOAD_TIMEOUT_MS,
  offline,
  projectError,
  selectedProject,
  workspaceOf,
} from "../project/state.js";
import { ACTIVE_RUN_STATES } from "../runner/model.js";
import { reasonOf } from "./commands.js";
import { inOrder, outcomeOf } from "./model.js";
import { changedThreads, listLabels, listThreads, newestChange } from "./repository.js";

/** @typedef {import("./model.js").Thread} Thread */
/**
 * @typedef {{ threads: Thread[], loaded: boolean, error: any, seq: number, started: number | null, gone: string[],
 *   since: import("./repository.js").Since | null, stale: boolean, opened: unknown }} Entry
 *   seq: its newest read, an older answer is dropped; started: when that began, while it is open;
 *   gone: what was deleted since that read began, its answer may still hold it;
 *   since: the newest changes known, null: the next read is a full one; stale: to be read once it is in
 *   front; opened: which opening of the project it was read for
 * @typedef {{ labels: string[], error: any, loaded: boolean, seq: number, due: boolean }} Labels
 * @typedef {{ state: "asking" | "read" | "failed", text: string | null, at: number }} Reason
 */

/** A write can become visible after a later one: changes are asked for from this much earlier, in s. */
const OVERLAP_S = 60;
/** How many reasons are asked for at once: each is a process. */
const REASONS = 3;
/** Longer than the command's own timeout: the copy that asked is gone and never answers. */
const REASON_MS = 60_000;

/** @type {Map<string, Entry>} by project */
let entries = new Map();
/** @type {Map<string, Labels>} by project */
let labels = new Map();
/** @type {Map<string, Reason>} by run: a thread that is reopened may fail again for another reason */
let reasons = new Map();
/** @type {Set<string>} the threads in sight although their group is closed */
let revealed = new Set();

export function _resetForTests() {
  revealed = new Set();
  entries = new Map();
  labels = new Map();
  reasons = new Map();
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

/** The project a thread is listed in. @param {string} uuid @returns {string | null} */
export function projectOfThread(uuid) {
  for (const [project, { threads }] of entries)
    if (threads.some((t) => t.uuid === uuid)) return project;
  return null;
}

/** Whether the threads were read, and why the last read failed. @param {string} project */
export function stateOf(project) {
  const { loaded, error } = entries.get(project) ?? { loaded: false, error: null };
  return { loaded, error };
}

/** Why a thread failed; null when it did not, bakers has no reason, or it is not read yet.
 *  @param {string} uuid */
export const reasonFor = (uuid) => reasons.get(threadOf(uuid)?.run?.uuid ?? "")?.text ?? null;

/** Keeps a thread in sight while its group is closed, until a group is opened or closed. @param {string} uuid */
export const reveal = (uuid) => void revealed.add(uuid);
/** @param {string} uuid */
export const isRevealed = (uuid) => revealed.has(uuid);
export const hideRevealed = () => revealed.clear();

/** @type {(() => void)[]} */
const readers = [];
/** Has `fn` called with every read of threads, before anything is drawn from it. @param {() => void} fn */
export const onRead = (fn) => void readers.push(fn);

/** Whether a thread has come to its end since: it went on, it ended in another run, or its run was still
 *  shown going on, as the threads and the runs are two requests. @param {Thread} was @param {Thread} is */
const endedSince = (was, is) =>
  was.state !== "ended" ||
  was.run?.uuid !== is.run?.uuid ||
  (was.run?.state !== is.run?.state && ACTIVE_RUN_STATES.includes(was.run?.state ?? ""));

/** Reveals what has just failed or stopped, also in a run no read showed going on; what was resolved needs
 *  no look. What the first read finds is no news. @param {Thread[]} before @param {Thread[]} after */
function revealEnded(before, after) {
  const held = new Map(before.map((t) => [t.uuid, t]));
  for (const t of after) {
    const was = held.get(t.uuid);
    const outcome = was && endedSince(was, t) ? outcomeOf(t) : null;
    if (outcome === "resolved") revealed.delete(t.uuid);
    else if (outcome) reveal(t.uuid);
  }
}

/** The labels a new thread of the project may carry. @param {string} project
 *  @returns {{ labels: string[], error: any, loaded: boolean }} */
export function labelsOf(project) {
  const l = labels.get(project);
  // Without the project list nobody knows its workspace.
  if (!l) return { labels: [], error: projectError(), loaded: false };
  return { labels: l.labels, error: l.error, loaded: l.loaded };
}

/** Asks for a read of a project's threads, else the open one's, and again for the labels and the reasons
 *  that could not be read; the window's tasks do it. @param {string | null} [project] */
export function requestThreads(project = selectedProject()) {
  if (!project) return;
  const l = labels.get(project);
  if (l?.error) l.due = true;
  for (const [run, r] of reasons) if (r.state === "failed") reasons.delete(run);
  invalidate("threads", project);
}

/** Asks why the project's failed threads failed, a few at a time. @param {string} project
 *  @returns {Promise<void>} */
async function askReasons(project) {
  const asking = [...reasons.values()].filter(
    (r) => r.state === "asking" && Date.now() - r.at < REASON_MS,
  ).length;
  const next = threadsOf(project)
    .flatMap(({ uuid, state, run }) =>
      state === "ended" && run?.state === "failed" && !reasons.has(run.uuid)
        ? [{ uuid, run: run.uuid }]
        : [],
    )
    .slice(0, REASONS - asking);
  await Promise.all(
    next.map(async ({ uuid, run }) => {
      /** @type {Reason} */
      const mine = { state: "asking", text: null, at: Date.now() };
      reasons.set(run, mine);
      try {
        mine.text = await reasonOf(uuid);
        mine.state = "read";
      } catch {
        mine.state = "failed"; // the thread reads "Failed"
      }
      await askReasons(project);
    }),
  );
}

/** Reads the labels unless they were read; a failure is labelsOf's to tell. @param {string} project */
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

/** @param {string} project @returns {Entry} */
function entryOf(project) {
  const entry = entries.get(project) ?? {
    threads: [],
    loaded: false,
    error: null,
    seq: 0,
    started: null,
    gone: [],
    since: null,
    stale: false,
    opened: null,
  };
  entries.set(project, entry);
  return entry;
}

/** The threads held with those that changed; one that did not stays the same object, and so does the
 *  list without a difference. @param {Thread[]} held @param {Thread[]} changed */
function merged(held, changed) {
  const byId = new Map(held.map((t) => [t.uuid, t]));
  const news = changed.filter((t) => JSON.stringify(byId.get(t.uuid)) !== JSON.stringify(t));
  if (!news.length) return held;
  for (const t of news) byId.set(t.uuid, t);
  return inOrder([...byId.values()]);
}

/** All threads of the project, or those that changed. @param {string} project @param {Entry} entry
 *  @param {import("../core/changes.js").Uuids | null} changed */
async function ask(project, { threads: held, since }, changed) {
  if (!since) {
    // Without the point to ask from, the next read is a full one again.
    const point = newestChange(project).catch(() => null);
    const [threads, newest] = await Promise.all([listThreads(project), point]);
    return { threads, newest };
  }
  const ago = (/** @type {number} */ s) => Math.max(0, s - OVERLAP_S);
  const from = { threads: ago(since.threads), runs: ago(since.runs) };
  const { threads, newest } = await changedThreads(project, from, changed);
  return {
    threads: merged(held, threads),
    newest: {
      threads: Math.max(since.threads, newest.threads),
      runs: Math.max(since.runs, newest.runs),
    },
  };
}

/** Reads the project's threads, beside a read under way: the older answer is dropped, so the newer read
 *  asks by time, from the same one, as it does for a stale entry and after a failure. @param {string} project
 *  @param {import("../core/changes.js").Uuids | null} [changed] the threads and runs to read; null: what
 *    changed since the newest change known @returns {Promise<void>} rejects when it fails */
export async function readThreads(project, changed = null) {
  const entry = entryOf(project);
  const seq = ++entry.seq;
  const owes = entry.stale || entry.error !== null || entry.started !== null;
  // The mark goes now, not with the answer: a failure starts no loop.
  Object.assign(entry, {
    stale: false,
    started: Date.now(),
    gone: [],
    opened: shared("bakers.projectAt"),
  });
  void readLabels(project);
  try {
    const { threads: found, newest } = await ask(project, entry, owes ? null : changed);
    if (seq !== entry.seq) return;
    const threads = withoutGone(found, entry.gone);
    const news = threads !== entry.threads || !entry.loaded || entry.error !== null;
    revealEnded(entry.threads, threads);
    Object.assign(entry, { threads, since: newest, loaded: true, error: null, started: null });
    for (const fn of readers) fn();
    if (news) signal();
  } catch (e) {
    if (seq !== entry.seq) return; // the newer read tells
    Object.assign(entry, { error: e, started: null });
    signal();
    throw e;
  }
  void askReasons(project);
}

/** The threads without those; the same list when it holds none of them.
 *  @param {Thread[]} threads @param {string[]} gone */
function withoutGone(threads, gone) {
  const left = threads.filter((t) => !gone.includes(t.uuid));
  return left.length < threads.length ? left : threads;
}

/** Drops threads gone from the server, whatever project they were of.
 *  @param {import("../core/changes.js").Uuids} gone */
export function drop({ threads: gone = [] }) {
  let hit = false;
  for (const entry of entries.values()) {
    entry.gone = [...entry.gone, ...gone];
    const left = withoutGone(entry.threads, gone);
    if (left === entry.threads) continue;
    entry.threads = left;
    hit = true;
  }
  if (hit) signal();
}

/** Marks the threads held as stale. @param {{ full: boolean, but?: string | null }} o full: their next
 *  read is a full one, with the labels; but: the project that is read now */
export function markStale({ full, but = null }) {
  for (const [project, entry] of entries) {
    if (project !== but) entry.stale = true; // else the read that follows takes the mark
    if (!full) continue;
    entry.since = null;
    // A read under way may only know what changed: its answer is dropped.
    if (project !== but) Object.assign(entry, { seq: entry.seq + 1, started: null });
  }
  if (full) for (const l of labels.values()) l.due = true;
}

/** Has one project's threads read once it is in front. @param {string} project */
export function readLater(project) {
  const entry = entries.get(project);
  if (entry) entry.stale = true;
}

/** The window's look at the project in front, however it came there: one unread or stale is asked for,
 *  and one that failed once it is opened again. A read open for LOAD_TIMEOUT_MS has failed; a late
 *  answer still counts. Local, but for the labels not read yet. */
export function openStale() {
  const project = selectedProject();
  if (!project || front() !== "project") return;
  const entry = entryOf(project);
  if (entry.started !== null) {
    if (Date.now() - entry.started < LOAD_TIMEOUT_MS) return;
    Object.assign(entry, { started: null, error: offline("threads") });
    return signal();
  }
  const again = entry.error && entry.opened !== shared("bakers.projectAt");
  if (entry.stale || again || !(entry.loaded || entry.error)) invalidate("threads", project);
  else void readLabels(project); // its workspace may be known only now
}
