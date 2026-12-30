// ticket/window: what the ticket module does once per window: load the store and keep the My runs
// count published; after that nothing is read unless asked for. It closes the ticket tabs left
// from versions that opened tickets as tabs; a ticket now shows in the panel.
import { closeAll } from "./tabs.js";
import { publishMyRuns, ready } from "./store.js";
import { loadChoices } from "../project/state.js";
import { follow } from "../core/signal.js";

/** The window task; without an interval it runs once. */
export function windowTask() {
  return {
    /** @param {import("gpui-kit").AsyncContext} cx */
    async run(cx) {
      // the count follows what is read later, with or without a Tickets list
      follow(cx, publishMyRuns);
      closeAll();
      // New ticket draws its project choice from the project list in its first frame
      loadChoices().catch(() => null);
      await ready();
      publishMyRuns();
    },
  };
}
