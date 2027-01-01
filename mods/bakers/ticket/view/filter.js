// ticket/view/filter (route ticket.filter): the dropdown of the tree's filter, in two steps: the kinds,
// then the values of the chosen one, with a search where they are many. A value is set at once and
// closes it. Right or Enter goes in, Left or the row above the values goes back; Esc closes.
import { div } from "gpui-kit";
import { h_flex, InputState } from "gpui-base";
import { perform } from "../../core/actions.js";
import { follow } from "../../core/signal.js";
import { PopupList, searchBox } from "../../ui/components/menu.js";

import { listState, projectChoices } from "../../project/state.js";
import { choices, counts, currentFilter, projectNames } from "../filter.js";
import { filterKinds, filterValues, kindOf } from "../presenter/filter.js";
import { getStore, loadError, menuCatalog } from "../store.js";
import { radius, space } from "../../ui/theme.js";

/** Whether the projects with open tickets are known: null while they or the tickets load. */
function projectsRead() {
  const { loaded, error } = listState();
  if (loaded && getStore().updated !== null) return { error: null };
  const failed = error ?? loadError();
  return failed ? { error: failed } : null;
}

/** @typedef {import("../presenter/filter.js").Kind} Kind */

export default class FilterMenu extends PopupList {
  width = 240;
  /** @type {Kind | null} the kind whose values show; null at the first step */
  kind = null;
  input = InputState.new({ placeholder: "Search" });

  /** @param {unknown} p @param {import("gpui-kit").AsyncContext} cx */
  init(p, cx) {
    super.init(p, cx);
    this.kind = null;
    this.input.on("change", (_e, cx) => {
      this.at = 0;
      this.reveal();
      cx.notify();
    });
    this.input.on("submit", (_e, cx) => {
      this.reveal();
      this.hot()?.choose(cx);
      cx.notify();
    });
    follow(cx); // the labels and types may land while it is open
  }

  hot() {
    return this.items().filter((i) => !i.disabled)[this.at];
  }

  focusTarget() {
    return this.typing ? this.input : this.handle;
  }

  /** Shows a kind's values, or with null the kinds again, on the one just left. @param {Kind | null} kind */
  step(kind) {
    const left = this.kind;
    this.kind = kind;
    this.input.set_value("");
    this.typing = kind !== null && kindOf(kind).search;
    this.at = kind
      ? 0
      : Math.max(
          0,
          this.items()
            .filter((i) => !i.disabled)
            .findIndex((i) => i.kind === left),
        );
    this.focusTarget().focus();
  }

  /** @returns {any[]} */
  items() {
    const filter = currentFilter();
    const store = getStore();
    const projects = projectNames(projectChoices());
    if (!this.kind)
      return filterKinds(filter, store.user, projects).map((r) => ({
        ...r,
        choose: () => (r.kind ? this.step(r.kind) : this.set(r.patch)),
      }));
    const records = store.records();
    const catalog = menuCatalog();
    return filterValues(
      this.kind,
      filter,
      counts(records, store.user, filter, catalog),
      { ...choices(records, catalog), projects },
      this.kind === "project" ? projectsRead() : catalog,
      this.input.value(),
    ).map((r) => ({ ...r, choose: () => this.set(r.patch) }));
  }

  /** @param {Partial<import("../filter.js").Filter> | undefined} patch */
  set(patch) {
    this.close();
    void perform(["ticket.filter", patch]);
  }

  /** @param {any} e */
  onKey(e) {
    if (e.key === "right" && !this.kind) {
      const { kind } = this.hot() ?? {};
      if (kind) this.step(kind);
      return true;
    }
    if (e.key !== "left" || !this.kind || this.input.value()) return false;
    this.step(null);
    return true;
  }

  /** @param {Record<string, import("gpui-kit").Color>} t */
  top(t) {
    if (!this.kind) return null;
    const back = h_flex()
      .id("filter-back")
      .px(space.inline)
      .py(space.inline_xs)
      .gap(space.inline_xs)
      .items_center()
      .rounded(radius.xs)
      .cursor_pointer()
      .text_color(t.muted)
      .hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => {
        this.step(null);
        cx.notify();
      })
      .child("‹")
      .child(kindOf(this.kind).label);
    return div()
      .child(back)
      .children(this.typing ? [searchBox(this.input, t)] : []);
  }
}
