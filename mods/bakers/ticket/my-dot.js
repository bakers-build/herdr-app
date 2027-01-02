// ticket/my-dot: the projects whose green dot is on in the tree: they show only the tickets with an active
// run of the user. Kept in memory only, so that it is off after a restart. This module draws nothing.
import { signal } from "../core/signal.js";

/** @type {string[]} */
let on = [];

export function _resetForTests() {
  on = [];
}

/** The projects it is on for. */
export const onlyMine = () => on;

/** @param {string[]} next */
function keep(next) {
  if (next.length === on.length && next.every((p) => on.includes(p))) return;
  on = next;
  signal();
}

/** @param {string} project @param {boolean} is */
export const setOnlyMine = (project, is) =>
  keep([...on.filter((p) => p !== project), ...(is ? [project] : [])]);

/** It goes off where the user's last run ended. @param {Set<string>} mine the projects that have one
 *  (presenter/tree.js myProjects) */
export const dropEnded = (mine) => keep(on.filter((p) => mine.has(p)));
