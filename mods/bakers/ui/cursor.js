// ui/cursor: which line of a list the keyboard is on, by its key, so that it stays there when lines come and
// go. Once its line is gone it is on none: no key may act on the one that took its place.

/** @template {{ key: string }} L */
export class Cursor {
  /** @type {string | null} */
  at = null;
  /** @type {string | null} the line last brought into view */
  shown = null;

  /** The line it is on, null when that is not among them. @param {L[]} lines @returns {L | null} */
  line(lines) {
    return lines.find((l) => l.key === this.at) ?? null;
  }

  /** Goes up or down and stays at the ends; from nowhere it takes the first line.
   *  @param {L[]} lines @param {number} by */
  move(lines, by) {
    const at = lines.findIndex((l) => l.key === this.at);
    const next = at < 0 ? 0 : Math.min(lines.length - 1, Math.max(0, at + by));
    this.at = lines[next]?.key ?? null;
  }
}
