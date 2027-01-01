// thread/repository: reading a project's threads, their runs and the labels a thread may carry,
// through JSON:API (bb_thread, bb_run, bb_term).
import { changedSince, inParts, lastChange, search } from "../core/api.js";
import { inOrder, toThread } from "./model.js";

/** drupal_internal__id grows with every run; the uuid the pages are sorted by says nothing of age. */
const RUN_FIELDS = {
  "bb_run--thread": [
    "drupal_internal__id",
    "state",
    "executor",
    "runtime",
    "closed",
    "worktree_path",
    "worktree_kept",
    "thread_id",
  ],
};
/** The labels that say something to a thread: which agent, which runtime. */
const KINDS = /^(agent|runtime):/;

/** @typedef {import("../core/api.js").Condition} Condition */

/** The newest run of each thread. @param {any[]} runs @returns {Map<string, any>} by thread */
function newestOf(runs) {
  const newest = new Map();
  for (const r of runs) {
    const thread = r.thread_id?.id;
    if (!thread) continue;
    const had = newest.get(thread);
    if (!had || Number(r.drupal_internal__id) > Number(had.drupal_internal__id))
      newest.set(thread, r);
  }
  return newest;
}

/** The threads a condition names, each with its newest run. @param {Condition} its
 *  @param {Condition} theirRuns the same for the runs */
async function find(its, theirRuns) {
  const [threads, runs] = await Promise.all([
    search("bb_thread", "bb_thread", {
      filter: [its],
      include: ["conductor_id", "conductor_id.owner_user_id", "owner_user_id"],
      sort: "id",
      limit: 50,
      all: true,
    }),
    search("bb_run", "thread", {
      filter: [theirRuns],
      fields: RUN_FIELDS,
      sort: "id",
      limit: 50,
      all: true,
    }),
  ]);
  const newest = newestOf(runs);
  // A run refused before it had a worktree says nothing about a kept one.
  const placed = newestOf(runs.filter((r) => r.worktree_path));
  // A thread created between two pages may come on both.
  const byId = new Map(threads.map((t) => [t.id, t]));
  return [...byId.values()].map((t) => toThread(t, newest.get(t.id), placed.get(t.id)));
}

/** Every thread of a project with its newest run, in the order they are listed.
 *  @param {string} project @returns {Promise<import("./model.js").Thread[]>} */
export const listThreads = async (project) =>
  inOrder(await find(["project_id.id", "=", project], ["thread_id.project_id.id", "=", project]));

/** When a thread of the project and when a run of one last changed: the point to ask from.
 *  @typedef {{ threads: number, runs: number }} Since Unix seconds, the server's */
/** @param {string} project @returns {Promise<Since>} */
export async function newestChange(project) {
  const [threads, runs] = await Promise.all([
    lastChange("bb_thread", "bb_thread", [["project_id.id", "=", project]]),
    lastChange("bb_run", "thread", [["thread_id.project_id.id", "=", project]]),
  ]);
  return { threads, runs };
}

/** The project's threads that changed since then, and those with a changed run.
 *  @param {string} project @param {Since} since @param {import("../core/changes.js").Uuids | null} [named]
 *    the threads and runs to read instead, as far as they are the project's
 *  @returns {Promise<{ threads: import("./model.js").Thread[], newest: Since }>} */
export async function changedThreads(project, since, named = null) {
  const [threads, runs] = await Promise.all([
    changedSince("bb_thread", "bb_thread", since.threads, {
      filter: [["project_id.id", "=", project]],
      named: named && (named.threads ?? []),
    }),
    changedSince("bb_run", "thread", since.runs, {
      filter: [["thread_id.project_id.id", "=", project]],
      fields: ["thread_id"],
      named: named && (named.runs ?? []),
    }),
  ]);
  const ids = new Set([...threads.rows.map((t) => t.id), ...runs.rows.map((r) => r.thread_id?.id)]);
  ids.delete(undefined);
  return {
    threads: await inParts([...ids], (part) =>
      find(["id", "IN", part], ["thread_id.id", "IN", part]),
    ),
    newest: { threads: threads.newest, runs: runs.newest },
  };
}

/** The agent: and runtime: labels of a workspace, sorted. @param {string} workspace
 *  @returns {Promise<string[]>} */
export async function listLabels(workspace) {
  const terms = await search("bb_term", "label", {
    filter: [["workspace_id.id", "=", workspace]],
    sort: "id",
    limit: 50,
    all: true,
  });
  return [...new Set(terms.map((t) => String(t.name)))].filter((n) => KINDS.test(n)).sort();
}
