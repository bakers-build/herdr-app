// ticket/view/tree (route ticket.tree, the block spaces in the sidebar): the readable projects with
// their open tickets, the way into both. A click or Enter opens a row in the middle, the arrow folds;
// Up and Down move and the middle follows, in the preview tab (core/opened.js). The head has the search, My runs with its number, the
// filter's dropdown (view/filter.js) with a chip per active filter below it, + and ...; a failed read
// stands above the rows, which stay; the row below them has Refresh and when everything was last read. The state Recently closed
// lists the server's closed tickets, page by page. The tree takes the keyboard when a detail comes to
// the front (core/front.js) and tells of presses outside it, below which stand Herdr's agents.
import { div, svg } from "gpui-kit";
import { h_flex, Input, InputState, ScrollHandle, v_flex } from "gpui-base";
import { shared } from "herdr";
import { perform } from "../../core/actions.js";
import { classify } from "../../core/errors.js";
import { pressedOutside, widenTree } from "../../core/front.js";
import { treeNarrow } from "../../core/herdr.js";
import { openObject } from "../../core/side.js";
import { follow, lasting, share, signal } from "../../core/signal.js";
import { fullAt, invalidate, refreshing } from "../../core/stale.js";
import { toQuery } from "../../list/query.js";
import {
  listState,
  loadChoices,
  offline,
  openProject,
  projectChoices,
  reloadChoices,
} from "../../project/state.js";
import { button } from "../../ui/components/button.js";
import { openMenu } from "../../ui/components/menu.js";
import { pager } from "../../ui/components/pager.js";
import { failureView } from "../../ui/components/state.js";
import { mono } from "../../ui/components/text.js";
import { openForm } from "../../ui/form/dialog.js";
import { keyboardTaker } from "../../ui/keyboard.js";
import { icons, tokens, UI_FONT } from "../../ui/theme.js";
import { counts, currentFilter, isActive, listForFilter, projectNames } from "../filter.js";
import { mergeClosed } from "../changes.js";
import { emptyText } from "../list/index.js";
import { needsYou } from "../needs.js";
import { filterChips } from "../presenter/filter.js";
import { freshness } from "../presenter/fresh.js";
import { OTHER, treeRows } from "../presenter/tree.js";
import {
  loadExpired,
  getStore,
  LOAD_TIMEOUT_MS,
  loadError,
  needsLoad,
  ready,
  serve,
} from "../store.js";
import { openTicket } from "../tabs.js";
import { filterButtonAt, openFilter } from "./commands.js";

/** @typedef {import("../presenter/tree.js").Row} Row */
/**
 * @typedef {{ key: string | null, project?: string, rows: any[], more: boolean, page: number, asked: object | null,
 *   failure: import("../../core/errors.js").Failure | null }} Pages
 *   the closed tickets read so far, of one project when given; asked: the request under way
 */

/** @returns {Pages} */
const noPages = (/** @type {string | null} */ key = null) => ({
  key,
  rows: [],
  more: false,
  page: -1,
  asked: null,
  failure: null,
});

/** @typedef {{ kind: "project", uuid: string } | { kind: "ticket", id: string }} Target what a row opens */

/** A row's name among the rows: the object it opens. @param {Target} r */
const keyOf = (r) => (r.kind === "project" ? `project|${r.uuid}` : `ticket|${r.id}`);
const openKey = () => {
  const o = openObject();
  return o ? `${o.kind}|${o.id}` : null;
};

const unfolded = () => {
  const v = shared("bakers.unfolded");
  return /** @type {string[]} */ (Array.isArray(v) ? v : []);
};
/** @param {string} project @param {boolean} on */
const setUnfolded = (project, on) =>
  share("bakers.unfolded", [...unfolded().filter((p) => p !== project), ...(on ? [project] : [])]);

/** The search field takes Left and Right for its caret before any listener hears them. In this key
 *  context around it they fold instead: the field's own is "Input", and the later binding wins. */
const FOLDING = "BakersTreeFolding";
const FOLD = "bakers.tree.fold";
const UNFOLD = "bakers.tree.unfold";

export default class Tree {
  /** @type {import("gpui-kit").FocusHandle} init sets it before the first render */
  handle = /** @type {any} */ (null);
  search = InputState.new({ placeholder: "Search" });
  searching = false;
  /** Whether a row was opened since the search last changed: Enter then stays on it. */
  picked = false;
  /** Whether the arrows went to a row since the keyboard last was the search's: Left and Right fold. */
  folding = false;
  /** @type {import("gpui-base").ScrollHandle} */
  scroll = /** @type {any} */ (null);
  /** @type {string | null} the row the keys are on */
  cursor = null;
  /** @type {string | null} the open object last seen: another one takes the cursor */
  opened = null;
  /** @type {string | null} the row last scrolled to */
  scrolled = null;
  pages = noPages();
  /** Which of the store's closed and reopened tickets the pages have (closedChanges). */
  closed = 0;
  /** @type {number | null} the refresh the projects were last listed for */
  epoch = null;
  takeKeyboard = keyboardTaker("tree");

  /** @param {unknown} _props @param {import("gpui-kit").AsyncContext} cx */
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.scroll = ScrollHandle.new();
    const context = `${FOLDING} > Input`;
    cx.bind_keys([
      { keystroke: "left", action: FOLD, context },
      { keystroke: "right", action: UNFOLD, context },
    ]);
    this.search.on("change", (_e, cx) => {
      this.picked = false;
      this.folding = false;
      cx.notify();
    });
    this.search.on("focus", (_e, cx) => {
      this.searching = true;
      cx?.notify?.();
    });
    this.search.on("blur", (_e, cx) => {
      this.searching = false;
      cx?.notify?.();
    });
    this.takeKeyboard(this.handle);
    follow(cx, (cx) => this.check(cx));
    this.check(cx);
  }

  /** What a change asks for: the keyboard, what nobody has read yet or what was asked for, the
   *  projects anew with every refresh, and the first page of the closed tickets.
   *  @param {import("gpui-kit").Context} cx */
  check(cx) {
    // An arrow or Enter in the search opens a row: what is typed next still goes into the field.
    this.takeKeyboard(this.searching ? this.search : this.handle);
    if (needsLoad()) lasting(cx, () => void ready());
    serve(cx);
    const epoch = getStore().epoch();
    if (epoch !== this.epoch) {
      const first = this.epoch === null;
      this.epoch = epoch;
      this.listProjects(cx, first ? loadChoices : reloadChoices);
    }
    const { seq } = getStore().closedChanges();
    if (seq !== this.closed) {
      this.closed = seq;
      this.pages.rows = this.withTurned(this.pages.rows, this.pages);
    }
    this.checkPages(cx, 0);
  }

  /** The closed tickets read, with those that closed or opened again since: their pages are not read
   *  again. @param {any[]} rows @param {{ project?: string, more: boolean }} pages */
  withTurned(rows, { project, more }) {
    return mergeClosed(rows, getStore().closedChanges().rows, project, more);
  }

  /** @param {import("gpui-kit").Context} cx @param {() => Promise<unknown>} read */
  listProjects(cx, read) {
    lasting(cx, (cx) => {
      cx.timer.after(LOAD_TIMEOUT_MS, (cx) => {
        loadExpired(); // a hanging read has failed now, of tickets and of projects
        cx.notify();
      });
      read().then(signal, signal); // a failure is listState()'s to tell
    });
  }

  /** Reads closed tickets up to a page when the filter lists them; a refresh or another project starts
   *  over. After a refresh what was read stays until the first new page is there.
   *  @param {import("gpui-kit").Context} cx @param {number} page */
  checkPages(cx, page) {
    const filter = currentFilter();
    const { def } = listForFilter(filter);
    if (!def.load) return;
    const project = filter.project ?? undefined;
    const key = `${getStore().epoch()}|${project ?? ""}`;
    if (this.pages.key !== key) {
      const rows = this.pages.project === project ? this.pages.rows : [];
      this.pages = { ...noPages(key), project, rows };
    }
    const at = this.pages;
    if (at.page >= page || at.asked || at.failure) return;
    const asked = {};
    at.asked = asked;
    /** The page's one outcome; a later one is dropped. @param {Partial<Pages>} outcome */
    const land = (outcome) => {
      if (at.asked !== asked) return;
      Object.assign(at, outcome, { asked: null });
      signal();
    };
    const load = async () => {
      const next = at.page + 1;
      const rows = (await def.load(toQuery(def, { project }, next))).map((/** @type {any} */ t) =>
        getStore().row(t),
      );
      const more = rows.length === def.pager.limit;
      // One that closed meanwhile moved the server's pages: it may come twice.
      const held = new Set(next ? at.rows.map((/** @type {any} */ r) => r.uuid) : []);
      const all = next
        ? [...at.rows, ...rows.filter((/** @type {any} */ r) => !held.has(r.uuid))]
        : rows;
      land({ rows: this.withTurned(all, { project, more }), more, page: next });
    };
    lasting(cx, (cx) => {
      cx.timer.after(LOAD_TIMEOUT_MS, () => land({ failure: classify(offline("tickets")) }));
      load().catch((e) => land({ failure: classify(e) }));
    });
  }

  /** What is drawn: the rows, how many tickets match, and what stands in place of missing ones. */
  result() {
    const filter = currentFilter();
    const store = getStore();
    const list = listForFilter(filter);
    const closed = Boolean(list.def.load);
    const projects = listState();
    const failure =
      (closed && this.pages.failure) || classify(loadError()) || classify(projects.error);
    // Before the projects are known every ticket would stand under Other.
    const loading =
      !failure &&
      (!projects.loaded ||
        (closed ? this.pages.page < 0 && !this.pages.rows.length : store.updated === null));
    const { rows, matches, first } = loading
      ? { rows: [], matches: null, first: null }
      : treeRows({
          projects: projectChoices(),
          records: closed ? this.pages.rows : store.records(),
          filter,
          query: this.search.value(),
          user: store.user,
          unfolded: unfolded(),
        });
    const empty = loading
      ? "Loading tickets…"
      : rows.length || failure
        ? null
        : emptyText(list, this.search.value(), isActive(filter, store.user));
    return { rows, matches, first, failure, empty, more: closed && !loading && this.pages.more };
  }

  /** Opens what a row stands for. @param {Target} r @param {import("../../core/opened.js").As} [as] */
  open(r, as) {
    this.cursor = keyOf(r);
    this.picked = true;
    this.folding = as === "preview"; // the arrow keys, not Enter or a click
    if (r.kind === "ticket") openTicket(r.id, { as });
    else if (r.uuid !== OTHER) openProject(r.uuid, { as });
    this.opened = openKey();
  }

  /** Where the keys are: the cursor's row, or -1 when it is not among the rows. @param {Row[]} rows */
  at(rows) {
    return rows.findIndex((r) => keyOf(r) === this.cursor);
  }

  /** Where the arrows go on from: the cursor's row, or its project's while that hides it.
   *  @param {Row[]} rows */
  from(rows) {
    const at = this.at(rows);
    if (at >= 0 || !this.cursor?.startsWith("ticket|")) return at;
    const project = getStore().byId(this.cursor.slice("ticket|".length))?.project;
    return rows.findIndex((r) => r.kind === "project" && r.uuid === project);
  }

  /** @param {number} delta */
  move(delta) {
    const { rows } = this.result();
    const at = this.from(rows);
    const next = at < 0 ? 0 : Math.min(rows.length - 1, Math.max(0, at + delta));
    if (rows[next] && next !== at) this.open(rows[next], "preview");
    else if (rows[next]) this.picked = this.folding = true; // already there, as at the only match
  }

  /** Right unfolds a project; Left folds it, and goes from a ticket to its project.
   *  @param {boolean} on */
  fold(on) {
    const { rows } = this.result();
    const r = rows[this.from(rows)];
    if (!r) return;
    if (r.kind === "ticket") {
      const its = rows.find((p) => p.kind === "project" && p.uuid === r.project);
      if (!on && its) this.open(its, "preview");
    } else setUnfolded(r.uuid, on);
  }

  /** What Enter opens: the row the keys are on, or the open object while a fold or a filter hides it;
   *  in a search the first one it found, also in a folded project, unless the keys are on another found
   *  one or went to a row since. @returns {Target | undefined} */
  entered() {
    const { rows, first } = this.result();
    const at = rows[this.at(rows)];
    if (at && (!first || this.picked || at.kind === "ticket" || at.named)) return at;
    const open = openObject();
    if (first || !open || this.search.value().trim()) return first ?? rows[0];
    return open.kind === "project"
      ? { kind: "project", uuid: open.id }
      : { kind: "ticket", id: open.id };
  }

  /** Reads tickets and projects again, or the closed page that failed. Nothing while a refresh is
   *  open but for such a page. @param {import("gpui-kit").Context} cx */
  refresh(cx) {
    if (this.pages.failure) this.pages.key = null;
    if (!getStore().loading) invalidate();
    this.check(cx);
  }

  /** @param {any} e @param {import("gpui-kit").Context} cx */
  onKey(e, cx) {
    const k = e.keystroke;
    if (k === "down" || k === "up") this.move(k === "down" ? 1 : -1);
    else if (k === "enter" || k === "cmd-enter") {
      const r = this.entered();
      if (r) this.open(r);
    } else if (k === "escape" && (this.searching || this.search.value())) {
      this.search.set_value("");
      this.searching = false;
      this.handle.focus();
    } else if (this.searching) return;
    else if (k === "right" || k === "left") this.fold(k === "right");
    else if (k === "/") {
      this.folding = false;
      this.search.focus();
    } else if (k === "f") openFilter();
    else if (k === "n") openForm("create");
    else if (k === "r") this.refresh(cx);
    else return;
    cx.stop_propagation();
    cx.notify();
  }

  /** An active filter with the × that lets go of it.
   *  @param {ReturnType<typeof filterChips>[number]} c */
  chip({ kind, label, patch }) {
    const t = tokens();
    return h_flex()
      .id(`chip-${kind}`)
      .h(20)
      .max_w_full()
      .min_w(0)
      .pl(8)
      .items_center()
      .rounded(10)
      .border(1)
      .border_color(t.border)
      .bg(t.raised)
      .text_size(11)
      .child(div().min_w(0).truncate().child(label))
      .child(
        div()
          .id(`chip-${kind}-remove`)
          .flex_none()
          .px(6)
          .text_color(t.muted)
          .cursor_pointer()
          .hover((s) => s.text_color(t.foreground))
          .tooltip("Remove this filter")
          .accessibility_label(`Remove the filter ${label}`)
          .on_click(() => void perform(["ticket.filter", patch]))
          .child("×"),
      );
  }

  /** @param {number | null} matches */
  head(matches) {
    const t = tokens();
    const fold = (/** @type {boolean} */ on) => {
      return (/** @type {unknown} */ _e, /** @type {import("gpui-kit").Context} */ cx) => {
        this.fold(on);
        cx.notify();
      };
    };
    const filter = currentFilter();
    const store = getStore();
    const n = counts(store.records(), store.user, filter);
    const small = { h: 24, px: 8, size: 12 };
    const chips = filterChips(filter, store.user, projectNames(projectChoices()));
    const mine = button(
      "tree-my-runs",
      "My runs",
      () => void perform(["ticket.filter", { myRuns: !filter.myRuns }]),
      small,
    )
      .gap(6)
      .child(div().text_color(t.muted).child(String(n.myRuns)));
    const filterButton = button("tree-filter", "Filter", openFilter, small)
      .gap(6)
      .on_window_mouse_move((e) => {
        filterButtonAt(/** @type {any} */ (e.bounds));
      })
      .child(svg(icons.down).size(10).text_color(t.muted));
    const lit = (/** @type {any} */ el) => el.border_color(t.accent).bg(t.selected);
    return v_flex()
      .id("tree-head")
      .flex_none()
      .gap(6)
      .p(8)
      .border_b(1)
      .border_color(t.border)
      .child(
        h_flex()
          .gap(6)
          .items_center()
          .child(
            h_flex()
              .id("tree-search")
              .flex_1()
              .min_w(0)
              .h(26)
              .px(8)
              .items_center()
              .rounded(6)
              .border(1)
              .border_color(this.searching ? t.accent : t.border)
              .bg(t.surface)
              .when(this.folding, (el) => el.key_context(FOLDING))
              .on_action(FOLD, fold(false))
              .on_action(UNFOLD, fold(true))
              .on_mouse_down("left", (_e, cx) => {
                cx.stop_propagation();
                this.folding = false;
                cx.notify();
              })
              .child(Input.new(this.search).w_full()),
          )
          .child(button("tree-new", "+", () => openForm("create"), small).tooltip("New ticket"))
          .child(
            button(
              "tree-menu",
              "...",
              () => openMenu([{ label: "Refresh", action: ["ticket.refresh"] }]),
              small,
            ),
          ),
      )
      .child(
        h_flex()
          .gap(6)
          .items_center()
          .child(filter.myRuns ? lit(mine) : mine)
          .child(chips.length ? lit(filterButton) : filterButton)
          .when(matches !== null, (el) =>
            el.child(
              div()
                .id("tree-count")
                .flex_none()
                .text_size(11)
                .text_color(t.muted)
                .child(matches === 1 ? "1 ticket" : `${matches} tickets`),
            ),
          ),
      )
      .children(
        chips.length
          ? [
              h_flex()
                .id("tree-chips")
                .min_w(0)
                .flex_wrap()
                .gap(4)
                .children(chips.map((c) => this.chip(c))),
            ]
          : [],
      );
  }

  /** The row below the rows: it does not scroll with them. */
  foot() {
    const t = tokens();
    const busy = refreshing() || getStore().loading;
    const { label, age, disabled } = freshness({ busy, at: fullAt(), now: Date.now() });
    return h_flex()
      .id("tree-foot")
      .flex_none()
      .gap(8)
      .p(8)
      .items_center()
      .border_t(1)
      .border_color(t.border)
      .child(
        button(
          "tree-refresh",
          label,
          (_e, cx) => {
            this.refresh(cx);
            cx.notify();
          },
          { h: 24, px: 8, size: 12, disabled },
        ),
      )
      .children(
        age === null
          ? []
          : [
              div()
                .id("tree-updated")
                .min_w(0)
                .truncate()
                .text_size(11)
                .text_color(t.muted)
                .child(age),
            ],
      );
  }

  /** What both kinds of row share. @param {Row} r @param {string} id */
  line(r, id) {
    const t = tokens();
    const on = keyOf(r) === this.cursor;
    return h_flex()
      .id(id)
      .flex_none()
      .min_w(0)
      .mx(4)
      .pr(8)
      .gap(6)
      .items_center()
      .rounded(4)
      .cursor_pointer()
      .selected(on)
      .when(on, (el) => el.bg(t.selected))
      .hover((s) => (on ? s : s.bg(t.hover)))
      .on_click((_e, cx) => {
        this.open(r);
        cx.notify();
      });
  }

  /** @param {import("../presenter/tree.js").ProjectRow} r */
  project(r) {
    const t = tokens();
    const muted = (/** @type {string} */ text) => div().text_color(t.muted).child(text);
    return this.line(r, `project-${r.uuid}`)
      .h(26)
      .child(
        div()
          .id(`fold-${r.uuid}`)
          .flex_none()
          .w(22)
          .h(26)
          .flex()
          .items_center()
          .justify_center()
          .on_click((_e, cx) => {
            cx.stop_propagation(); // the row's click opens the project
            setUnfolded(r.uuid, !r.unfolded);
            cx.notify();
          })
          .child(
            svg(r.unfolded ? icons.down : icons.right)
              .size(10)
              .text_color(t.muted),
          ),
      )
      .child(div().min_w(0).truncate().font_semibold().child(r.name))
      .children(r.workspace ? [muted(r.workspace).min_w(0).truncate().text_size(11)] : [])
      .child(div().flex_1())
      .child(muted(String(r.open)).flex_none().text_size(11));
  }

  /** @param {import("../presenter/tree.js").TicketRow} r */
  ticket(r) {
    const t = tokens();
    const needs = needsYou(r.id, r.uuid);
    return this.line(r, `row-${r.id}`)
      .py(3)
      .pl(26)
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .child(
            h_flex()
              .gap(6)
              .child(mono(r.id, 11).flex_none())
              .child(
                div()
                  .text_size(11)
                  .text_color(t.muted)
                  .child(r.state ?? ""),
              ),
          )
          .child(div().min_w(0).truncate().child(r.title))
          .children(
            needs
              ? [
                  div()
                    .id(`needs-${r.id}`)
                    .min_w(0)
                    .truncate()
                    .text_size(11)
                    .text_color(t.blocked)
                    .child(needs.text),
                ]
              : [],
          ),
      );
  }

  /** The cursor follows what was opened elsewhere; the row it reaches comes into view.
   *  @param {Row[]} rows */
  follow(rows) {
    const now = openKey();
    if (now !== this.opened) {
      this.opened = now;
      this.cursor = now;
    }
    const at = this.at(rows);
    if (this.cursor === this.scrolled || at < 0) return;
    this.scrolled = this.cursor;
    this.scroll.scroll_to_item(at);
  }

  /** @param {import("gpui-kit").Context} _cx */
  render(_cx) {
    const t = tokens();
    const root = v_flex()
      .id("tree")
      .size_full()
      .min_h(0)
      .bg(t.chrome)
      .font_family(UI_FONT)
      .text_size(12)
      .text_color(t.foreground)
      .track_focus(this.handle)
      .on_mouse_down("left", () => this.handle.focus())
      .on_mouse_down_out((e) => pressedOutside(/** @type {any} */ (e)))
      .on_key_down((e, cx) => this.onKey(e, cx));
    if (treeNarrow())
      return root.p(4).child(
        button("tree-widen", "", () => widenTree(), { h: 32, px: 9 })
          .tooltip("Show projects and tickets")
          .child(svg(icons.folders).size(16)),
      );
    const { rows, matches, failure, empty, more } = this.result();
    this.follow(rows);
    const retry =
      !getStore().loading || this.pages.failure
        ? (/** @type {any} */ _e, /** @type {import("gpui-kit").Context} */ cx) => this.refresh(cx)
        : null;
    return root
      .child(this.head(matches))
      .children(failure ? [div().id("tree-failure").child(failureView(failure, retry))] : [])
      .child(
        v_flex()
          .id("tree-rows")
          .flex_1()
          .min_h(0)
          .py(4)
          .overflow_y_scrollbar()
          .track_scroll(this.scroll)
          .children(rows.map((r) => (r.kind === "project" ? this.project(r) : this.ticket(r))))
          .children(
            more
              ? [
                  pager(`Show ${listForFilter(currentFilter()).def.pager.limit} more`, (_e, cx) => {
                    this.checkPages(cx, this.pages.page + 1);
                    cx.notify();
                  }),
                ]
              : [],
          )
          .children(empty ? [div().px(12).py(8).text_color(t.muted).child(empty)] : []),
      )
      .child(this.foot());
  }
}
