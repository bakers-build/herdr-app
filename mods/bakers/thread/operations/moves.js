// thread/operations/moves: a thread asked to leave a state, started or reopened: sent once, whoever asks,
// and under way until the list tells. A refusal is kept for where the thread stands.
import { classify } from "../../core/errors.js";
import { signal } from "../../core/signal.js";
import { projectOfThread, requestThreads, threadOf } from "../store.js";

/** What the list still shows unchanged after this long can be asked for again. */
const LISTED_MS = 60_000;

/** @param {(uuid: string) => Promise<unknown>} send @param {string} from the state it leaves */
export function moves(send, from) {
  /** run: its newest run at the press; taken: when the server took it, null before.
   *  @type {Map<string, { run: string | null, taken: number | null }>} */
  const open = new Map();
  /** @type {Map<string, { run: string | null, why: string }>} */
  const refused = new Map();
  const runOf = (/** @type {string} */ uuid) => threadOf(uuid)?.run?.uuid ?? null;
  /** Whether the list shows the thread as it was. @param {string} uuid @param {string | null} run */
  const unchanged = (uuid, run) => (threadOf(uuid)?.state ?? from) === from && runOf(uuid) === run;

  /** @param {string} uuid */
  function underWay(uuid) {
    const move = open.get(uuid);
    if (!move) return false;
    if (move.taken === null) return true;
    if (unchanged(uuid, move.run) && Date.now() - move.taken < LISTED_MS) return true;
    open.delete(uuid);
    return false;
  }

  return {
    underWay,
    /** Why the last one was refused; null when it was not, or the thread went on since. @param {string} uuid */
    refusal(uuid) {
      const last = refused.get(uuid);
      return last && unchanged(uuid, last.run) ? last.why : null;
    },
    /** Sends it unless it is under way and has the project's threads read again; a refusal is kept and
     *  thrown. @param {string} uuid @param {string} [project] its project, while it is not listed */
    async begin(uuid, project) {
      if (underWay(uuid)) return;
      const run = runOf(uuid);
      open.set(uuid, { run, taken: null });
      refused.delete(uuid);
      signal();
      try {
        await send(uuid);
        open.set(uuid, { run, taken: Date.now() });
      } catch (e) {
        open.delete(uuid);
        refused.set(uuid, { run, why: classify(e)?.message ?? String(e) });
        throw e;
      } finally {
        signal();
        requestThreads(project ?? projectOfThread(uuid) ?? undefined);
      }
    },
    reset() {
      open.clear();
      refused.clear();
    },
  };
}
