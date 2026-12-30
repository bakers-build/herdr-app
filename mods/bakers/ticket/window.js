// ticket/window: what the ticket module does once per window: load the store and keep the My runs
// count published; after that nothing is read unless asked for. It closes the ticket tabs left
// from versions that opened tickets as tabs; a ticket now shows in the panel. Every two seconds it
// also tells which of your offline runners have waiting tickets.
import { setShared, shared } from "herdr";
import { closeAll } from "./tabs.js";
import { getStore, publishMyRuns, ready } from "./store.js";
import { currentProjects, loadChoices } from "../project/state.js";
import { getRunners } from "../runner/store.js";
import { follow } from "../core/signal.js";
import { waitsForRunner } from "./rules.js";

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
