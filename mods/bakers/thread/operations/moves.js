// thread/operations/moves: a thread asked to leave a state, started or reopened: sent once, whoever asks,
// and under way until a read shows that it went on. A refusal is kept as long as the thread stands where it
// stood. Both end with the read, not when somebody asks: the thread may come back to where it was.
import { classify } from "../../core/errors.js";
import { signal } from "../../core/signal.js";
import { onRead, projectOfThread, requestThreads, threadOf } from "../store.js";

/** What the list still shows unchanged after this long can be asked for again. */
const LISTED_MS = 60_000;

/** @param {(uuid: string) => Promise<unknown>} send @param {string} from the state it leaves */
export function moves(send, from) {
  /** run: its newest run at the press; taken: when the server took it, null before; went: whether a read
   *  showed it elsewhere since.
   *  @type {Map<string, { run: string | null, taken: number | null, went: boolean }>} */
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
    return !move.went && Date.now() - move.taken < LISTED_MS;
  }

  onRead(() => {
    for (const [uuid, move] of open) if (!unchanged(uuid, move.run)) move.went = true;
    for (const [uuid, { run }] of refused) if (!unchanged(uuid, run)) refused.delete(uuid);
  });

  return {
    underWay,
    /** Why the last one was refused; null when it was not, or the thread went on since. @param {string} uuid */
    refusal: (uuid) => refused.get(uuid)?.why ?? null,
    /** Sends it unless it is under way and has the project's threads read again; a refusal is kept and
     *  thrown. @param {string} uuid @param {string} [project] its project, while it is not listed */
    async begin(uuid, project) {
      if (underWay(uuid)) return;
      const run = runOf(uuid);
      /** @type {{ run: string | null, taken: number | null, went: boolean }} */
      const move = { run, taken: null, went: false };
      open.set(uuid, move);
      refused.delete(uuid);
      signal();
      try {
        await send(uuid);
        move.taken = Date.now();
      } catch (e) {
        open.delete(uuid);
        if (!move.went) refused.set(uuid, { run, why: classify(e)?.message ?? String(e) });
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
