// ticket/presenter/runner: the ticket's runner as its Properties say it: its name, whether it is online, and
// whether the ticket waits for it. Starting one: cmd-K, and Spaces....
import { getRunners } from "../../runner/store.js";
import { getStore } from "../store.js";

/** @param {any} tk the ticket's detail; null without a runner */
export function runnerLine(tk) {
  if (!tk.runner) return null;
  const known = getRunners().runner(tk.runner);
  const online = known?.online ?? tk.runnerInfo?.online ?? null;
  const store = getStore();
  const row = store.byId(tk.identifier);
  return {
    name: known?.label ?? tk.runnerInfo?.label ?? "Runner",
    // null when neither read tells it
    text: online === null ? "state not known" : online ? "online" : "offline",
    waits: online === false && Boolean(row) && store.waitsForRunner(row),
  };
}
