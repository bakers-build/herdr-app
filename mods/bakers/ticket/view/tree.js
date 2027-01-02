// ticket/view/tree (route ticket.tree, the block spaces in the sidebar): the readable projects with
// their open tickets, the way into both. A click or Enter opens a row in the middle, the arrow folds;
// Up and Down move and the middle follows, in the preview tab (core/opened.js). The head has the search and
// the filter's button (view/filter.js), which only adds filters; the row below it
// (components/projects-row.js) counts the projects, has the filters that are on (view/active-filters.js) and the
// switch to the pinned ones; a project's row is
// components/project-row.js. A failed read stands above the rows, which stay. The state Recently closed
// lists the server's closed tickets, page by page. The tree takes the keyboard when a detail comes to
// the front (core/front.js).
import { InputState, ScrollHandle } from "gpui-base";
import { shared } from "herdr";
import { perform } from "../../core/actions.js";
import { classify } from "../../core/errors.js";
import { widenTree } from "../../core/front.js";
import { treeNarrow, treeShown } from "../../core/herdr.js";
import { openObject } from "../../core/side.js";
import { follow, lasting, share, signal } from "../../core/signal.js";
import { invalidate } from "../../core/stale.js";
import { toQuery } from "../../list/query.js";
import {
  listState,
  loadChoices,
  offline,
  openProject,
  pinnedOnly,
  pins,
  projectChoices,
  reloadChoices,
  setPinnedOnly,
} from "../../project/state.js";
import { dotText, projectRow as projectFacts } from "../../project/presenter/tile.js";
import { entryRow } from "../../ui/components/entry-row.js";
import { pager } from "../../ui/components/pager.js";
import { panel, scrollList } from "../../ui/components/panel.js";
import { failureView } from "../../ui/components/state.js";
import { emptyNote } from "../../ui/components/text.js";
import { openForm } from "../../ui/form/dialog.js";
import { Hover } from "../../ui/hover.js";
import { keyboardHolder, keyboardTaker } from "../../ui/keyboard.js";
import { projectRow } from "../components/project-row.js";
import { projectsRow } from "../components/projects-row.js";
import { treeHead, widenButton } from "../components/tree-head.js";
import { currentFilter, isActive, listForFilter } from "../filter.js";
import { mergeClosed } from "../changes.js";
import { emptyText } from "../list/index.js";
import { dropEnded, onlyMine, setOnlyMine } from "../my-dot.js";
import { ticketDot } from "../presenter/dot.js";
import { activeText } from "../presenter/filter.js";
import { myProjects, OTHER, treeRows } from "../presenter/tree.js";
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
import { activeFiltersAt, filterButtonAt, openActiveFilters, openFilter } from "./commands.js";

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

const NO_PINS = "No pinned projects. Pin one with Pin project in its Actions.";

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
  /** the project the pointer is over */
  hover = new Hover();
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
    keyboardHolder("tree", this.handle, treeShown);
    const search = { focus: () => this.search.focus(), is_focused: () => this.searching };
    const takeSearch = keyboardHolder("tree-search", search, treeShown);
    follow(cx, (cx) => {
      this.check(cx);
      takeSearch();
    });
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
    this.checkDots();
    const { seq } = getStore().closedChanges();
    if (seq !== this.closed) {
      this.closed = seq;
      this.pages.rows = this.withTurned(this.pages.rows, this.pages);
    }
    this.checkPages(cx, 0);
  }

  /** A dot goes off with the user's last run in its project, once the runs and the projects are known. */
  checkDots() {
    const { updated, user } = getStore();
    if (!onlyMine().length || updated === null || !user || !listState().loaded) return;
    const records = getStore().records();
    const filter = currentFilter();
    dropEnded(myProjects({ projects: projectChoices(), records, filter, user }));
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

  /** What is drawn: the rows and what stands in place of missing ones. */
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
    const query = this.search.value();
    const searches = Boolean(query.trim());
    const marked = pins();
    const {
      rows,
      first,
      projects: listed,
    } = loading
      ? { rows: [], first: null, projects: null }
      : treeRows({
          projects: projectChoices(),
          records: closed ? this.pages.rows : store.records(),
          filter,
          query,
          user: store.user,
          unfolded: unfolded(),
          pins: marked,
          pinnedOnly: pinnedOnly(),
          onlyMine: onlyMine(),
        });
    const unpinned =
      pinnedOnly() && !searches && !projectChoices().some((p) => marked.includes(p.uuid));
    const empty = loading
      ? "Loading tickets…"
      : rows.length || failure
        ? null
        : unpinned
          ? NO_PINS
          : emptyText(list, query, isActive(filter, store.user));
    const more = closed && !loading && this.pages.more;
    // a search looks in every project, whatever the switch says
    const title = pinnedOnly() && !searches ? "Pinned projects" : "Projects";
    return { rows, first, failure, empty, more, title, listed };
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
    const ticket = getStore().byId(this.cursor.slice("ticket|".length));
    if (!ticket) return -1;
    const known = projectChoices().some((p) => p.uuid === ticket.project);
    const project = known ? ticket.project : OTHER;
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

  /** Shows only the user's active tickets of a project, unfolded, or all again. @param {Row} r its row */
  switchDot(r) {
    if (r.kind !== "project" || r.running === null) return;
    setOnlyMine(r.uuid, !r.mine);
    if (!r.mine) setUnfolded(r.uuid, true);
  }

  /** That of the project the keys are in. */
  switchDotHere() {
    const { rows } = this.result();
    const at = rows[this.from(rows)];
    const its = at?.kind === "ticket" ? at.project : at?.uuid;
    const row = rows.find((r) => r.kind === "project" && r.uuid === its);
    if (row) this.switchDot(row);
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
    else if (k === "shift-f") openActiveFilters();
    else if (k === "m") this.switchDotHere();
    else if (k === "n") this.create();
    else if (k === "r") this.refresh(cx);
    else if (k === "a") void perform(["object.actions"]);
    else return;
    cx.stop_propagation();
    cx.notify();
  }

  /** New ticket in the project given, else in that of the keyboard's row. @param {string} [project] */
  create(project) {
    const { rows } = this.result();
    const r = rows[this.at(rows)];
    const its = project ?? (r?.kind === "ticket" ? r.project : r?.uuid);
    openForm("create", its && its !== OTHER ? { project: its } : {});
  }

  head() {
    /** @param {boolean} on @returns {(e: unknown, cx: import("gpui-kit").Context) => void} */
    const fold = (on) => (_e, cx) => {
      this.fold(on);
      cx.notify();
    };
    return treeHead({
      input: this.search,
      searching: this.searching,
      keys: {
        context: this.folding ? FOLDING : null,
        actions: [
          [FOLD, fold(false)],
          [UNFOLD, fold(true)],
        ],
      },
      onPress: (_e, cx) => {
        cx.stop_propagation();
        this.folding = false;
        cx.notify();
      },
      onFilter: () => openFilter(),
      onFilterAt: filterButtonAt,
    });
  }

  /** @param {Row} r @param {number} i */
  row(r, i) {
    const on = keyOf(r) === this.cursor;
    const press = (/** @type {unknown} */ _e, /** @type {import("gpui-kit").Context} */ cx) => {
      this.open(r);
      cx.notify();
    };
    if (r.kind === "ticket")
      return entryRow(`row-${r.id}`, {
        form: "indented",
        name: r.id,
        title: r.title,
        dot: ticketDot(r),
        on,
        press,
      });
    const { uuid } = r;
    const plus = uuid !== OTHER && (r.unfolded || on || this.hover.at === uuid);
    return projectRow({
      uuid,
      name: r.name,
      tooltip: [r.name, r.workspace].filter(Boolean).join(" · "),
      ...projectFacts(r),
      dot: {
        on: r.mine,
        text: dotText(r),
        press: (_e, cx) => {
          this.switchDot(r);
          cx.notify();
        },
      },
      pinned: r.pinned,
      unfolded: r.unfolded,
      first: i === 0,
      on,
      press,
      onFold: (_e, cx) => {
        setUnfolded(uuid, !r.unfolded);
        cx.notify();
      },
      onHover: (over, cx) => this.hover.set(uuid, over, cx),
      onCreate: plus ? () => this.create(uuid) : null,
    });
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

  parts() {
    const { rows, failure, empty, more, title, listed } = this.result();
    this.follow(rows);
    const retry =
      !getStore().loading || this.pages.failure
        ? (/** @type {any} */ _e, /** @type {import("gpui-kit").Context} */ cx) => this.refresh(cx)
        : null;
    const next = (/** @type {any} */ _e, /** @type {import("gpui-kit").Context} */ cx) => {
      this.checkPages(cx, this.pages.page + 1);
      cx.notify();
    };
    const filter = currentFilter();
    const { def } = listForFilter(filter);
    const active = activeText(filter, getStore().user);
    return [
      this.head(),
      projectsRow({
        title,
        count: listed,
        filters: active
          ? { text: active, press: () => openActiveFilters(), at: activeFiltersAt }
          : null,
        pinned: pinnedOnly(),
        onPinned: (_e, cx) => {
          setPinnedOnly(!pinnedOnly());
          cx.notify();
        },
      }),
      ...(failure ? [failureView(failure, retry, { id: "tree-failure" })] : []),
      scrollList(
        "tree-rows",
        this.scroll,
        [
          ...rows.map((r, i) => this.row(r, i)),
          ...(more ? [pager(`Show ${def.pager.limit} more`, next)] : []),
          ...(empty ? [emptyNote(empty, { tall: true })] : []),
        ],
        { close: true },
      ),
    ];
  }

  render() {
    const narrow = treeNarrow();
    return panel("tree", {
      ground: "chrome",
      inset: narrow,
      focus: this.handle,
      onKey: (e, cx) => this.onKey(e, cx),
      children: narrow ? [widenButton(() => widenTree())] : this.parts(),
    });
  }
}
