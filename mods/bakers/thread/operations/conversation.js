// thread/operations/conversation: Start conversation: creates the project's main thread as New
// thread proposes it (no labels, no worktree of its own) and starts it. The runner may come from a menu:
// a copy of the mod that ends when a row is chosen, and a call begun in it with it. So the wish is
// noted here and the view in the middle, which stays, sends it.
import { notify } from "herdr";
import { classify } from "../../core/errors.js";
import { signal } from "../../core/signal.js";
import { create } from "../commands.js";
import { threadOf } from "../store.js";
import { startThread } from "./thread.js";

const TITLE = "Main thread";
/** A created thread that is not listed after this long does not hold the button any more. */
const LISTED_MS = 60_000;

/** @type {Map<string, { runner: string, sent: boolean, thread: string | null, at: number }>} the
 *  conversations being started, by project */
const wishes = new Map();

export function _resetForTests() {
  wishes.clear();
}

/** Whether a conversation is being started and its thread not listed yet. @param {string} project */
export function isStarting(project) {
  const w = wishes.get(project);
  if (!w) return false;
  if ((w.thread && threadOf(w.thread)) || Date.now() - w.at > LISTED_MS) {
    wishes.delete(project);
    return false;
  }
  return true;
}

/** Notes that one shall start on this runner. @param {string} project @param {string} runner */
export function startConversation(project, runner) {
  if (isStarting(project)) return;
  wishes.set(project, { runner, sent: false, thread: null, at: Date.now() });
  signal();
}

export const conversationsWait = () => [...wishes.values()].some((w) => !w.sent);

/** Sends what waits: only for a copy that stays. */
export async function sendConversations() {
  await Promise.all(
    [...wishes].map(async ([project, w]) => {
      if (w.sent) return;
      w.sent = true;
      try {
        w.thread = (
          await create({ runner: w.runner, title: TITLE, labels: [], worktree: false })
        ).uuid;
        w.at = Date.now();
      } catch (e) {
        wishes.delete(project);
        notify({
          title: "Conversation not started",
          body: classify(e)?.message ?? String(e),
          level: "error",
        });
        return signal();
      }
      await startThread(w.thread, project); // refused, the thread stays and offers Start
    }),
  );
}
