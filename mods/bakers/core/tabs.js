// core/tabs: keyed tabs of registered kinds. Herdr's TabInfo carries no props
// and run() returns no tab id (herdr.d.ts v0.1.15), so a keyed tab is recognised by its name: the
// kind's `match` pattern (group 1 = key, group 2 = the rest of the name). A kind is registered as
// get("tab", kind) = { route?, props?(key), match? }.
import { panes } from "herdr";
import { all } from "./registry.js";

/** @param {string} name @returns {{ kind: string, key: string, rest: string } | null} */
export function parseName(name) {
  for (const def of all("tab")) {
    const m = def.match?.exec(name ?? "");
    if (m) return { kind: def.id, key: m[1], rest: m[2] };
  }
  return null;
}

/** The program in a tab: the agent's before another. @param {string} id */
export function programOf(id) {
  const mine = panes().filter((p) => p.tab === id);
  return (mine.find((p) => p.program?.agent) ?? mine[0])?.program;
}

/** A tab's name; one Herdr named itself (tb2) is called by its program.
 *  @param {{ id: string, name: string }} tab */
export const plainName = ({ id, name }) =>
  /^tb\d+$/.test(name) ? (programOf(id)?.name ?? "Terminal") : name;
