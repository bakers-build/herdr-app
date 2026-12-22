// ticket/window: what the ticket module does once per window, every 60 s: refresh the store,
// publish the needs-you count and toast new questions. On its first run it closes the ticket
// tabs left from versions that opened tickets as tabs; a ticket now shows in the panel.
import { closeAll } from "./tabs.js";
import { watchNeeds } from "./needs.js";
import { getStore, loadError, loadExpired, publishNeeds, ready } from "./store.js";
import { loadChoices } from "../project/state.js";

/** The window task, with its own memory of who asked at the last refresh. */
export function windowTask() {
  /** @type {string[] | null} */
  let asked = null;
  let swept = false;
  return {
    every: 60000,
    async run() {
      if (!swept) {
        swept = true;
        closeAll();
        // New ticket draws its project choice from the project list in its first frame
        loadChoices().catch(() => null);
      }
      // A first load that failed or hangs since an earlier tick is read again: nobody may press Retry.
      loadExpired();
      const failed = loadError() !== null;
      if (!(await ready())) return;
      const store = getStore();
      if (store.updated ? Date.now() - store.updated > 1000 : failed) await store.refresh();
      publishNeeds();
      // Until a load answered nobody is known to ask: the first good one only records.
      if (store.updated) asked = watchNeeds(asked, store);
    },
  };
}
