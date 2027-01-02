// ticket/view/active-filters (route ticket.active-filters): the filters that are on, a popup below their button
// above the tree: a line for each kind with its value and an × that lets go of it, and Clear all. A line itself
// leads to its kind's values (view/filter.js). It stays until none is on.
import { perform } from "../../core/actions.js";
import { follow } from "../../core/signal.js";
import { projectChoices } from "../../project/state.js";
import { FRAME, PopupList } from "../../ui/components/menu.js";
import { currentFilter, DEFAULT_FILTER, projectNames } from "../filter.js";
import { activeFilters } from "../presenter/filter.js";
import { getStore } from "../store.js";
import { openFilter } from "./commands.js";

export const WIDTH = 260;

export default class ActiveFilters extends PopupList {
  width = WIDTH - FRAME;
  spaced = true;

  /** @param {unknown} p @param {import("gpui-kit").AsyncContext} cx */
  init(p, cx) {
    super.init(p, cx);
    follow(cx, () => this.settle());
  }

  /** After a change: the keys stay on a line; with only Clear all left it closes. */
  settle() {
    const { length } = this.items();
    if (length === 1 && !this.closed) this.close();
    this.keepWithin(length);
  }

  /** @returns {any[]} */
  items() {
    const active = activeFilters(currentFilter(), getStore().user, projectNames(projectChoices()));
    return [
      ...active.map(({ kind, label, value, patch }) => ({
        key: kind,
        label,
        value,
        remove: { label: `Remove filter ${label}`, run: () => this.set(patch) },
        choose: () => {
          this.close();
          openFilter(kind);
        },
      })),
      {
        key: "clear",
        label: "Clear all",
        quiet: true,
        separator: true,
        choose: () => this.set(DEFAULT_FILTER),
      },
    ];
  }

  /** @param {Partial<import("../filter.js").Filter>} patch */
  set(patch) {
    void perform(["ticket.filter", patch]);
  }

  /** @param {any} e */
  onKey(e) {
    if (e.key !== "delete" && e.key !== "backspace") return false;
    this.items()[this.at]?.remove?.run();
    return true;
  }
}
