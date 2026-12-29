// thread/repository: reading a project's threads, their runs and the labels a thread may carry,
// through JSON:API (bb_thread, bb_run, bb_term).
import { search } from "../core/api.js";
import { inOrder, toThread } from "./model.js";

/** drupal_internal__id grows with every run; the uuid the pages are sorted by says nothing of age. */
const RUN_FIELDS = {
  "bb_run--thread": ["drupal_internal__id", "state", "executor", "runtime", "thread_id"],
};
/** The labels that say something to a thread: which agent, which runtime. */
const KINDS = /^(agent|runtime):/;

/** Every thread of a project with its newest run, in the order they are listed.
 *  @param {string} project @returns {Promise<import("./model.js").Thread[]>} */
export async function listThreads(project) {
  const [threads, runs] = await Promise.all([
    search("bb_thread", "bb_thread", {
      filter: [["project_id.id", "=", project]],
      include: ["conductor_id", "conductor_id.owner_user_id"],
      sort: "id",
      limit: 50,
      all: true,
    }),
    search("bb_run", "thread", {
      filter: [["thread_id.project_id.id", "=", project]],
      fields: RUN_FIELDS,
      sort: "id",
      limit: 50,
      all: true,
    }),
  ]);
  /** @type {Map<string, any>} */
  const newest = new Map();
  for (const r of runs) {
    const thread = r.thread_id?.id;
    if (!thread) continue;
    const had = newest.get(thread);
    if (!had || Number(r.drupal_internal__id) > Number(had.drupal_internal__id))
      newest.set(thread, r);
  }
  // A thread created between two pages may come on both.
  const byId = new Map(threads.map((t) => [t.id, t]));
  return inOrder([...byId.values()].map((t) => toThread(t, newest.get(t.id))));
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
