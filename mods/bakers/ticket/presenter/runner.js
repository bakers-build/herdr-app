// ticket/presenter/runner: the ticket's runner as the panel says it: online or offline, whether
// the ticket waits for it, and the start (runner/presenter/detail.js, as the overlay says it).
import { runnerStatus } from "../../runner/presenter/detail.js";
import { getRunners } from "../../runner/store.js";
import { getStore } from "../store.js";

/** @param {any} tk the ticket's detail; null without a runner */
export function runnerLine(tk) {
  if (!tk.runner) return null;
  const known = getRunners().runner(tk.runner);
  const online = known?.online ?? Boolean(tk.runnerInfo?.online);
  const store = getStore();
  const row = store.byId(tk.identifier);
  // before the runners were read nothing can be started
  const status = known && !online ? runnerStatus(tk.runner) : null;
  return {
    uuid: tk.runner,
    name: known?.label ?? tk.runnerInfo?.label ?? "Runner",
    online,
    waits: !online && Boolean(row) && store.waitsForRunner(row),
    status,
  };
}
