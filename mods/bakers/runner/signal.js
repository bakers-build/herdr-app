// runner/signal: a runner touches .bakers/ui-refresh in its checkout after a write to bakers.
// The checkouts on this computer are watched for it, and a touch asks for
// what changed (core/stale.js). Nothing is sent from here, and a folder that can not be watched tells
// nothing: Refresh stays. A connected machine's folders are out of Herdr's reach.
import { watchFolder } from "herdr";
import { written } from "../core/stale.js";
import { localFolders } from "./checkout.js";

/** After how long a folder that could not be watched is tried again, in ms. */
const RETRY_MS = 30_000;

/** What is watched, by folder; null: waits for the next look, a number: for that time.
 *  @type {Map<string, import("herdr").FolderWatch | number | null>} */
const watches = new Map();

/** @param {string} folder */
function stop(folder) {
  const watch = watches.get(folder);
  watches.delete(folder);
  if (watch && typeof watch === "object") watch.cancel();
}

/** Watches the folder until it goes, Herdr takes the watch back or it fails. @param {string} folder */
async function follow(folder) {
  for (;;) {
    /** @type {import("herdr").FolderWatch | undefined} */
    let watch;
    try {
      watch = watchFolder(folder);
      watches.set(folder, watch);
      const paths = await watch;
      if (watches.get(folder) !== watch) return; // stopped, or another one watches it by now
      if (paths.some((p) => p === folder || p.endsWith("/.bakers/ui-refresh"))) written();
      if (paths.length) continue;
      watches.set(folder, null); // taken back: asking again at once could take another's
    } catch {
      if (!watch || watches.get(folder) === watch) watches.set(folder, Date.now() + RETRY_MS);
    }
    return;
  }
}

/** Herdr cancels the watches of a copy of the mod that closed; the next look starts them anew. */
export function forgetWatches() {
  for (const folder of [...watches.keys()]) stop(folder);
}

/** The window task: compares the checkouts with what is watched. */
export function signalTask() {
  return {
    every: 5000,
    async run(now = Date.now()) {
      const folders = new Set(localFolders().map((f) => `${f === "/" ? "" : f}/.bakers`));
      for (const folder of [...watches.keys()]) if (!folders.has(folder)) stop(folder);
      for (const folder of folders) {
        const held = watches.get(folder);
        if (held && (typeof held === "object" || held > now)) continue;
        void follow(folder);
      }
    },
  };
}
