// ui/places: where a line of a list stands in the window, for a menu opened by a key: without a place Herdr
// opens it where the mouse pressed last. Herdr tells where an element is only as the pointer moves, but its
// size whenever it changes; so the list's own place and the sizes of its lines give every line's.
import { settings } from "herdr";

/** The line between two rows, in px (list-row.js). */
const RULE = 1;
const zoom = () => Number(settings().zoom ?? 1);

export class Places {
  /** @type {(string | null)[]} the list's children from the top, null for the line between two rows */
  keys = [];
  /** @type {Map<string, number>} */
  heights = new Map();
  /** @type {{ right: number, top: number, zoom: number } | null} */
  list = null;

  /** Where the list is, as a pointer move tells.
   *  @param {{ x: number, y: number, width: number } | undefined} bounds */
  stands(bounds) {
    if (bounds) this.list = { right: bounds.x + bounds.width, top: bounds.y, zoom: zoom() };
  }

  /** @param {string} key @param {number} height */
  measured(key, height) {
    this.heights.set(key, height);
  }

  /** A line's lower right corner; null while that is not known.
   *  @param {string | null} key @param {number} gap between two children
   *  @param {Pick<import("gpui-base").ScrollHandle, "offset">} scroll
   *  @returns {{ right: number, bottom: number } | null} */
  below(key, gap, scroll) {
    const { list } = this;
    const last = key === null ? -1 : this.keys.indexOf(key);
    if (!list || list.zoom !== zoom() || last < 0) return null;
    const heights = this.keys
      .slice(0, last + 1)
      .map((k) => (k === null ? RULE * list.zoom : this.heights.get(k)));
    let bottom = list.top + (last * gap - scroll.offset().y) * list.zoom;
    for (const height of heights) {
      if (height === undefined) return null;
      bottom += height;
    }
    return { right: list.right, bottom };
  }
}
