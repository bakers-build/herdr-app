// shell/palette: Herdr's own spaces and terminals in cmd-K (palette.rows, group "Spaces and
// terminals"): with an open object in front they have no list of their own on the screen.
import { run, spaces } from "herdr";
import { isDetail, showTerminals } from "../core/front.js";
import { plainName } from "../core/tabs.js";

/** Every space, each followed by its tabs. */
export function spaceRows() {
  return spaces().flatMap((s) => {
    const name = s.machine ? `${s.name} (${s.machine})` : s.name;
    return [
      { key: `space-${s.id}`, label: name, action: ["terminals.show", s.id] },
      ...s.tabs.map((t) => ({
        key: `tab-${t.id}`,
        label: `${name} · ${plainName(t)}`,
        action: ["terminals.show", s.id, t.id],
      })),
    ];
  });
}

/** Brings a space to the front, on this tab or its own active one. Herdr tells no change when it is
 *  the active one already, so the terminals are asked for first. @param {string} space
 *  @param {string} [tab] */
export function showSpaceTab(space, tab) {
  if (isDetail()) showTerminals();
  run("space.select", { id: space });
  if (tab) run("tab.select", { id: tab });
}
