// ticket/view/list (route ticket.list): the Tickets list (frame R2-4). It runs the list the
// Tickets filter (ticket/filter) picks with the list engine over the store's open tickets of
// every readable project, or over the pages a server list loads, keeps what the filter and the
// chosen projects let through, maps each row with the card view mode and draws the header (the
// header.tool contributions, the / text field, Refresh, ... and New ticket), the filter bar
// (Projects first), a failure the rows would hide, the cards, the pager and the hints. Keys: Up and
// Down select (the panel follows), Enter, cmd-Enter or a double click show the ticket in the panel
// (no tab), / the filter, N a new ticket, R refreshes.
import { div, svg } from "gpui-kit";
import { h_flex, Input, InputState, v_flex } from "gpui-base";
import { openRoute, viewOf } from "../../core/router.js";
import { setShared, shared } from "herdr";
import { follow, lasting, share, signal } from "../../core/signal.js";
import { perform } from "../../core/actions.js";
import { classify } from "../../core/errors.js";
import { all } from "../../core/registry.js";
import { selectTicket, selectedTicket } from "../tabs.js";
import { needsYou } from "../needs.js";
import { icons, tokens, UI_FONT } from "../../ui/theme.js";
import { button } from "../../ui/components/button.js";
import { ticketCard } from "../../ui/components/card.js";
import { chip } from "../../ui/components/chip.js";
import { pager } from "../../ui/components/pager.js";
import { openForm } from "../../ui/form/dialog.js";
import { openMenu } from "../../ui/components/menu.js";
import { failureView } from "../../ui/components/state.js";
import {
  getStore,
  LOAD_TIMEOUT_MS,
  loadError,
  menuCatalog,
  needsLoad,
  publishMyRuns,
  ready,
  refresh,
  serve,
} from "../store.js";
import {
  applyFilter,
  choices,
  clearFilter,
  counts,
  noValues,
  currentFilter,
  currentProjects,
  isActive,
  listForFilter,
} from "../filter.js";
import { STATES } from "../rules.js";
import { card, KEY_HINT } from "../presenter/card.js";
import { emptyText } from "../list/index.js";
import { toQuery } from "../../list/query.js";
import { runList } from "../../list/run.js";
import { loadChoices, offline, projectChoices, projectError } from "../../project/state.js";
import { projectsLabel } from "../../project/presenter/filter.js";

/** Stands in where a branch only runs with a failure; never shown. */
const NO_FAILURE = { kind: "failed", message: "", retry: false };
const cap = (/** @type {string} */ s) => s.charAt(0).toUpperCase() + s.slice(1);
/** @param {string} state the filter's state */
const stateLabel = (state) => (state === "closed" ? "Recently closed" : cap(state));
/** @param {any} patch the filter fields to change */
const filterBy = (patch) => ["ticket.filter", patch];

/**
 * The views of the header.tool contributions, made once from their routes and started; a route
 * that is not registered is skipped. The shell draws its contributions the same way.
 * @param {import("gpui-kit").AsyncContext} cx
 */
function launchTools(cx) {
  /** @type {any[]} */
  const views = [];
  /** @type {unknown[]} */
  const pending = [];
  for (const tool of all("header.tool")) {
    const C = viewOf(tool.route);
    if (!C) continue;
    const c = new C({ view: tool.route });
    views.push(c);
    pending.push(c.init?.({ view: tool.route }, cx));
  }
  cx.spawn(async (cx) => {
    await Promise.all(pending);
    cx.notify();
  });
  return views;
}

/** Why a chosen project cannot be shown: it is not among the readable ones and their list failed.
 *  @param {string[]} projects */
const unknownProject = (projects) =>
  projects.some((p) => !projectChoices().some((c) => c.uuid === p)) ? projectError() : null;

export default class TicketList {
  /** @type {import("gpui-kit").FocusHandle} init sets it before the first render */
  handle = /** @type {any} */ (null);
  filter = InputState.new({ placeholder: "Filter, / focuses" });
  filterFocused = false;
  /** @type {string | null} */
  selected = null;
  page = 0;
  /** @type {string | null} the view the page belongs to */
  key = null;
  /**
   * Pages a server list loaded: rows, whether there is more, the page reached; asked: the request
   * of the page under way.
   * @type {{ key: string | null, rows: any[], more: boolean, page: number, asked?: object | null, failure?: import("../../core/errors.js").Failure | null }}
   */
  server = { key: null, rows: [], more: false, page: -1 };
  /** @type {any[]} the header.tool views */
  tools = [];
  /** @type {string | null} the project counts last shared with the Projects popup */
  countsShared = null;
  /** @type {unknown} when the search field was last asked to be emptied (operations/project.js) */
  cleared = null;

  /** @param {unknown} _props @param {import("gpui-kit").AsyncContext} cx */
  init(_props, cx) {
    this.tools = launchTools(cx);
    this.cleared = shared("bakers.searchCleared");
    this.handle = cx.focus_handle();
    this.handle.focus();
    this.filter.on("change", (_e, cx) => cx.notify());
    this.filter.on("focus", (_e, cx) => {
      this.filterFocused = true;
      cx?.notify?.();
    });
    this.filter.on("blur", (_e, cx) => {
      this.filterFocused = false;
      cx?.notify?.();
    });
    follow(cx, (cx) => this.check(cx));
    // A server list (Recently closed) needs no store: it asks for its rows at once.
    this.check(cx);
    // The control's label names the chosen projects; loading them drops one no longer readable.
    cx.spawn(async (cx) => {
      try {
        await loadChoices();
      } catch {
        // the Projects popup names the failure
      }
      cx.notify();
    });
  }

  /** The list the filter runs, and the same list when it is a server list that needs loading. */
  wanted() {
    const list = listForFilter(currentFilter());
    return { list, server: list.def.load ? list : null };
  }

  /** What a change asks of the list: a new choice starts at page 0, a server list loads what is
   *  missing, and what nobody has read yet is read. @param {import("gpui-kit").Context} cx */
  check(cx) {
    const cleared = shared("bakers.searchCleared");
    if (cleared !== this.cleared) {
      this.cleared = cleared;
      this.filter.set_value("");
    }
    const { list, server } = this.wanted();
    const projects = currentProjects();
    const key = JSON.stringify([currentFilter(), projects]);
    if (key !== this.key) {
      this.key = key;
      this.page = 0;
    }
    // Overlays only choose and ask (their tasks end when they close): the tickets are loaded here
    // when the store has none yet, and what was asked for is read.
    if (needsLoad()) lasting(cx, () => void ready());
    serve(cx);
    // The status item counts My runs among the chosen projects.
    publishMyRuns();
    this.shareCounts();
    // The server list's rows belong to a project choice and to the last refresh: a new one of
    // either starts over.
    if (!server) return;
    const skey = `${getStore().epoch()}:${JSON.stringify(projects)}:${server.def.id}:${server.args.join(":")}`;
    if (this.server.key !== skey) this.server = { key: skey, rows: [], more: false, page: -1 };
    const page = list === server ? this.page : 0;
    const at = this.server;
    if (at.page >= page || at.asked || at.failure) return;
    this.loadPage(cx, server, projects);
  }

  /** Asks for the server list's next page. One still open after LOAD_TIMEOUT_MS has failed, and
   *  the failure stays until Retry. @param {import("gpui-kit").Context} cx @param {any} server
   *  @param {string[]} projects */
  loadPage(cx, server, projects) {
    const at = this.server;
    const { def, args } = server;
    const asked = {};
    at.asked = asked;
    /** The page's one outcome; a later one is dropped. @param {Partial<typeof at>} outcome */
    const land = (outcome) => {
      if (at.asked !== asked) return;
      Object.assign(at, outcome, { asked: null });
      signal();
    };
    const load = async () => {
      const page = at.page + 1;
      const rows = (await def.load(toQuery(def, { projects, args }, page))).map(
        (/** @type {any} */ t) => getStore().row(t),
      );
      land({ rows: [...at.rows, ...rows], more: rows.length === def.pager?.limit, page });
    };
    lasting(cx, (cx) => {
      cx.timer.after(LOAD_TIMEOUT_MS, () => land({ failure: classify(offline("tickets")) }));
      load().catch((e) => land({ failure: classify(e) }));
    });
  }

  /** Shares each project's count with the Projects popup, a copy without the tickets. */
  shareCounts() {
    const store = getStore();
    if (store.updated === null) return;
    const n = counts(store.records(), store.user, currentFilter(), null, currentProjects());
    const json = JSON.stringify(n.projects);
    if (json === this.countsShared) return;
    this.countsShared = json;
    setShared("bakers.projectCounts", n.projects);
  }

  result() {
    const { list, server } = this.wanted();
    const isServer = list === server;
    const filter = currentFilter();
    const store = getStore();
    const base = applyFilter(isServer ? this.server.rows : store.records(), filter, {
      user: store.user,
      projects: currentProjects(),
    });
    return {
      list,
      ...runList(list.def, base, {
        args: list.args,
        exposed: this.filter.value(),
        page: this.page,
        server: isServer,
        more: this.server.more,
      }),
    };
  }

  records() {
    return this.result().rows;
  }

  /** Follows the shared selection, also one made outside the list (goto, create) that is not
   *  among the rows; only without one the first row is selected. @param {any[]} records */
  syncSelection(records) {
    const next = selectedTicket() ?? records[0]?.id ?? null;
    this.selected = next;
    share("bakers.selected", next);
  }

  /** @param {number} delta */
  move(delta) {
    const records = this.records();
    if (!records.length) return;
    const i = Math.max(
      0,
      records.findIndex((r) => r.id === this.selected),
    );
    this.selected = records[Math.min(records.length - 1, Math.max(0, i + delta))].id;
    share("bakers.selected", this.selected);
  }

  /** Shows the selected ticket in the panel. */
  open() {
    if (this.selected) selectTicket(this.selected);
  }

  menu() {
    openMenu([{ label: "Refresh", action: ["ticket.refresh"] }]);
  }

  /** What Refresh, R and Retry do; nothing is read while a refresh is open, except a failed page of
   *  a server list, which is asked for again.
   *  @param {import("gpui-kit").Context} cx */
  refresh(cx) {
    if (this.server.failure) this.server.key = null;
    if (!getStore().loading) lasting(cx, () => void refresh());
    this.check(cx);
  }

  refreshButton() {
    const { loading } = getStore();
    const label = loading ? "Refreshing…" : "Refresh";
    return button("refresh", label, (_e, cx) => this.refresh(cx), { disabled: loading });
  }

  /** @param {any} e @param {any} cx */
  onKey(e, cx) {
    const k = e.keystroke;
    if (k === "down" || k === "up") this.move(k === "down" ? 1 : -1);
    else if (k === "enter" || k === "cmd-enter") this.open();
    else if (this.filterFocused && k === "escape") {
      this.filter.set_value("");
      this.filterFocused = false;
      this.handle.focus();
    } else if (this.filterFocused) return;
    else if (k === "/") this.filter.focus();
    else if (k === "n") openForm("create");
    else if (k === "r") this.refresh(cx);
    else return;
    cx.stop_propagation();
    cx.notify();
  }

  /** @param {import("gpui-kit").Context} cx */
  header(cx) {
    const t = tokens();
    const row = h_flex().id("list-tools").items_center().gap(8);
    for (const c of this.tools) {
      const out = c.render(cx);
      row.children(Array.isArray(out) ? out : [out]);
    }
    return v_flex()
      .id("list-header")
      .gap(8)
      .px(12)
      .py(10)
      .border_b(1)
      .border_color(t.border)
      .child(
        row
          .child(
            h_flex()
              .id("filter")
              .w(220)
              .min_w(0)
              .h(28)
              .px(8)
              .items_center()
              .rounded(6)
              .border(1)
              .border_color(this.filterFocused ? t.accent : t.border)
              .bg(t.surface)
              .text_color(t.foreground)
              .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
              .child(Input.new(this.filter).w_full()),
          )
          .child(div().flex_1())
          .child(this.refreshButton())
          .child(button("list-menu", "...", () => this.menu()))
          .child(button("new-ticket", "New ticket", () => openForm("create"), { primary: true })),
      )
      .child(this.filterBar());
  }

  /** Projects, My runs, Mine, State, Label, Type and Clear; each count is what its choice
   *  would show with the other active parts of the filter and the chosen projects. */
  filterBar() {
    const t = tokens();
    const f = currentFilter();
    const projects = currentProjects();
    const store = getStore();
    const records = store.records();
    const catalog = menuCatalog(projects);
    const n = counts(records, store.user, f, catalog, projects);
    const values = choices(records, catalog, projects);
    /** @param {string} id @param {boolean} on */
    const control = (id, on) =>
      h_flex()
        .id(id)
        .flex_none()
        .h(24)
        .px(8)
        .gap(6)
        .items_center()
        .rounded(6)
        .border(1)
        .border_color(on ? t.accent : t.border)
        .bg(on ? t.selected : t.surface)
        .text_size(12);
    /** @param {string} id @param {boolean} on @param {string} label @param {() => void} onClick */
    const clickable = (id, on, label, onClick) =>
      control(id, on)
        .cursor_pointer()
        .hover((s) => (on ? s : s.bg(t.hover))) // an active control keeps its fill
        .on_click((_e, cx) => {
          onClick();
          cx.notify();
        })
        .child(label);
    /** @param {string} id @param {boolean} on @param {string} label @param {number} count @param {any} patch */
    const toggle = (id, on, label, count, patch) =>
      clickable(id, on, label, () => void perform(filterBy(patch))).child(
        div().text_color(t.muted).child(String(count)),
      );
    /** @param {string} id @param {string} label @param {boolean} on @param {import("../../ui/components/menu.js").MenuItem[]} items */
    const menu = (id, label, on, items) =>
      clickable(id, on, label, () => openMenu(items)).child(svg(icons.down).size(10));
    /** @param {"label" | "type"} field @param {string[]} options */
    const anyOf = (field, options) => [
      { label: "Any", action: filterBy({ [field]: null }), current: f[field] === null },
      ...(options.length ? [] : [{ label: noValues(field, catalog), disabled: true }]),
      ...options.map((v) => ({
        label: v,
        hint: String(n[field === "label" ? "labels" : "types"][v]),
        action: filterBy({ [field]: v }),
        current: f[field] === v,
      })),
    ];
    const mine =
      n.mine === null
        ? control("filter-mine", false).opacity(0.5).child("Mine").child(chip())
        : toggle("filter-mine", f.mine, "Mine", n.mine, { mine: !f.mine });
    const active = isActive(f, store.user, projects) || Boolean(this.filter.value());
    return h_flex()
      .id("filter-bar")
      .flex_wrap()
      .gap(6)
      .items_center()
      .child(
        clickable(
          "filter-projects",
          projects.length > 0,
          projectsLabel(projects, projectChoices()),
          () => openRoute("project.filter"),
        ).child(svg(icons.down).size(10)),
      )
      .child(toggle("filter-my-runs", f.myRuns, "My runs", n.myRuns, { myRuns: !f.myRuns }))
      .child(mine)
      .child(
        menu("filter-state", `State: ${stateLabel(f.state)}`, f.state !== "open", [
          {
            label: "Open",
            hint: String(n.open),
            action: filterBy({ state: "open" }),
            current: f.state === "open",
          },
          ...STATES.map((s) => ({
            label: cap(s),
            hint: String(n.states[s]),
            action: filterBy({ state: s }),
            current: f.state === s,
          })),
          {
            label: "Recently closed",
            action: filterBy({ state: "closed" }),
            current: f.state === "closed",
            separator: true,
          },
        ]),
      )
      .child(
        menu(
          "filter-label",
          `Label: ${f.label ?? "any"}`,
          f.label !== null,
          anyOf("label", values.labels),
        ),
      )
      .child(
        menu(
          "filter-type",
          `Type: ${f.type ?? "any"}`,
          f.type !== null,
          anyOf("type", values.types),
        ),
      )
      .when(active, (el) =>
        el.child(
          clickable("filter-clear", false, "Clear", () => {
            clearFilter();
            this.filter.set_value("");
          }),
        ),
      );
  }

  /** @param {import("gpui-kit").Context} cx */
  render(cx) {
    const t = tokens();
    const { list, rows: records, more } = this.result();
    this.syncSelection(records);
    const now = Date.now();
    // The tickets before their first answer: say that they load, never that there are none.
    const store = getStore();
    const loadingTickets =
      !records.length &&
      (list.def.load
        ? Boolean(this.server.asked) || (this.server.page < 0 && !this.server.failure)
        : store.error === null && store.updated === null);
    // A failed or hanging load shows its failure whenever no row shows, never "Nothing matches".
    const failure = loadingTickets
      ? null
      : list.def.load
        ? (this.server.failure ?? null)
        : records.length
          ? null
          : classify(loadError() ?? unknownProject(currentProjects()));
    // While a refresh is open only a failed page can be asked for again (refresh).
    const again = !store.loading || Boolean(list.def.load && this.server.failure);
    const retry = again
      ? (/** @type {any} */ _e, /** @type {import("gpui-kit").Context} */ cx) => this.refresh(cx)
      : null;
    // Rows that stay after a failed read do not tell of it: the failure stands above them.
    const stale = records.length ? classify(loadError()) : null;
    return v_flex()
      .id("tickets")
      .size_full()
      .min_h(0)
      .bg(t.surface)
      .font_family(UI_FONT)
      .text_size(13)
      .text_color(t.foreground)
      .track_focus(this.handle)
      .on_key_down((e, cx) => this.onKey(e, cx))
      .child(this.header(cx))
      .when(Boolean(stale), (el) =>
        el.child(
          div()
            .id("list-failure")
            .child(failureView(stale ?? NO_FAILURE, retry)),
        ),
      )
      .child(
        v_flex()
          .id("rows")
          .flex_1()
          .min_h(0)
          .gap(8)
          .p(12)
          .overflow_y_scrollbar()
          .children(
            records.map((r) =>
              ticketCard(
                card(r, { selected: r.id === this.selected, now, needs: needsYou(r.id, r.uuid) }),
                (e, cx) => {
                  this.selected = r.id;
                  share("bakers.selected", r.id);
                  if (e.click_count === 2) this.open();
                  cx.notify();
                },
              ),
            ),
          )
          .when(more, (el) =>
            el.child(
              pager(`Show ${list.def.pager?.limit ?? 50} more`, (_e, cx) => {
                this.page += 1;
                this.check(cx);
                cx.notify();
              }),
            ),
          )
          .when(Boolean(failure), (el) => el.child(failureView(failure ?? NO_FAILURE, retry)))
          .child(
            v_flex()
              .py(4)
              .gap(4)
              .text_size(12)
              .text_color(t.muted)
              .when(!failure, (el) =>
                el.child(
                  div().child(
                    loadingTickets
                      ? "Loading tickets…"
                      : emptyText(
                          list,
                          this.filter.value(),
                          !records.length &&
                            isActive(currentFilter(), getStore().user, currentProjects()),
                        ),
                  ),
                ),
              )
              .child(div().text_size(11).child(KEY_HINT)),
          ),
      );
  }

  /** Stops the header.tool views. @param {import("gpui-kit").AsyncContext} cx */
  async close(cx) {
    for (const c of this.tools) await c.close?.(cx);
  }
}
