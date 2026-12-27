// ticket/window: what the ticket module does once per window, every 60 s: refresh the store,
// publish the needs-you count and toast new questions. On its first run it closes the ticket
// tabs left from versions that opened tickets as tabs; a ticket now shows in the panel. Every two
// seconds it also tells which of your offline runners have waiting tickets.
import { setShared, shared } from "herdr";
import { closeAll } from "./tabs.js";
import { watchNeeds } from "./needs.js";
import { getStore, loadError, loadExpired, publishMyRuns, ready } from "./store.js";
import { currentProjects, loadChoices } from "../project/state.js";
import { getRunners } from "../runner/store.js";
import { waitsForRunner } from "./rules.js";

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
      publishMyRuns();
      // Until a load answered nobody is known to ask: the first good one only records.
      if (store.updated) asked = watchNeeds(asked, store);
    },
  };
}

/**
 * Your offline runners that have a waiting ticket among the chosen projects.
 * @param {any[]} rows the store's records @param {import("../runner/model.js").Runner[]} runners
 * @param {string[]} projects the chosen ones, none = every project
 * @param {{ uuid: string } | null} me
 * @returns {{ id: string, label: string }[]}
 */
export function waitingOffline(rows, runners, projects, me) {
  const open = new Set(rows.filter((r) => !r.closed).map((r) => r.uuid));
  const waiting = new Set(
    rows
      .filter((r) => !projects.length || projects.includes(r.project))
      .filter((r) => waitsForRunner(r, (uuid) => open.has(uuid)))
      .map((r) => r.runner),
  );
  return runners
    .filter((r) => me && r.owner?.uuid === me.uuid && !r.online && waiting.has(r.uuid))
    .map((r) => ({ id: r.uuid, label: r.label }));
}

/** Shares them for the gear's dot, once tickets and runners were read. */
export function publishWaiting() {
  const { runners, me, updated } = getRunners();
  const store = getStore();
  if (!updated || !store.updated) return;
  const found = waitingOffline(store.records(), runners, currentProjects(), me);
  if (JSON.stringify(found) !== JSON.stringify(shared("bakers.waitingOffline")))
    setShared("bakers.waitingOffline", found);
}
