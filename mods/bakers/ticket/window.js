// ticket/window: what the ticket module does once per window: load the store and keep the My runs
// count published; after that nothing is read unless something is stale (core/stale.js).
import { getStore, loadError, publishMyRuns, ready } from "./store.js";
import { loadChoices } from "../project/state.js";
import { follow, signal } from "../core/signal.js";
import { startList } from "../core/changes.js";
import { fullDone } from "../core/stale.js";

/** The window task; without an interval it runs once. */
export function windowTask() {
  return {
    /** @param {import("gpui-kit").AsyncContext} cx */
    async run(cx) {
      // the count follows what is read later, also while the tree is not drawn
      follow(cx, publishMyRuns);
      // New ticket draws its project choice from the project list in its first frame
      loadChoices().catch(() => null);
      void startList(); // beside the load: what changes from now on is named
      await ready();
      publishMyRuns();
      if (loadError()) return;
      fullDone(getStore().updated); // the start's load is a full read
      signal();
    },
  };
}
