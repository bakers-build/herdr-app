// ui/hover: which row of a list has the pointer. Herdr cannot style a part of a row under the pointer, so
// the view that draws the list keeps one of these and draws that row with what belongs to it then.

export class Hover {
  /** @type {string | null} */
  at = null;

  /** What a row's on_hover calls. The next row may hear of the pointer before this one hears that it
   *  left. @param {string} key @param {boolean} over @param {{ notify(): void }} cx */
  set(key, over, cx) {
    if (over) this.at = key;
    else if (this.at === key) this.at = null;
    cx.notify();
  }
}
