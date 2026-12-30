// ticket/presenter/runner: the ticket's runner as the panel says it: online or offline, whether
// the ticket waits for it, the button that adds its machine to Herdr, and the start (runner/presenter/detail.js, as the overlay says it).
import { runnerStatus } from "../../runner/presenter/detail.js";
import { offer } from "../../machine/store.js";
import { getRunners } from "../../runner/store.js";
import { getStore } from "../store.js";

/** @param {any} tk the ticket's detail; null without a runner */
export function runnerLine(tk) {
  if (!tk.runner) return null;
  const { runner, error } = getRunners();
  const known = runner(tk.runner);
  const online = known?.online ?? tk.runnerInfo?.online ?? null;
  const store = getStore();
  const row = store.byId(tk.identifier);
  // until the runners were read there is nothing to say about a start; a failed read is its reason
  const status = online === false && (known || error) ? runnerStatus(tk.runner) : null;
  return {
    uuid: tk.runner,
    name: known?.label ?? tk.runnerInfo?.label ?? "Runner",
    /** null when neither read tells it */
    online,
    text: online === null ? "state not known" : online ? "online" : "offline",
    waits: online === false && Boolean(row) && store.waitsForRunner(row),
    status,
    /** null when Herdr has its machine or cannot reach it */
    add: offer(known?.machine),
  };
}
