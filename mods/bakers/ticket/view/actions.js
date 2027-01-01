// ticket/view/actions: the actions palette (cmd-K, route ticket.actions, a window Herdr centres),
// navigated like Raycast: a stack of pages, each with its own field. The first page lists the
// target's actions (props.ticket, from frontTicket), the commands that carry a label with the rows
// other modules add (palette.rows; one with a group stands under that title) and, with
// text typed, the matching tickets. Change state, Move to, Go to ticket and a ticket's actions are
// pages; nothing opens a popup elsewhere, only the confirming dialogs. Typing matches fuzzily
// (core/fuzzy.js), best first. An action that cannot run stays listed with its reason and is
// skipped. props.page ("tickets", "move") and props.query open the palette on a page.
import { div } from "gpui-kit";
import { h_flex, Input, InputState, v_flex } from "gpui-base";
import { closeOverlay, keys, props } from "herdr";
import { perform } from "../../core/actions.js";
import { classify } from "../../core/errors.js";
import { fuzzyScore } from "../../core/fuzzy.js";
import { pressedPast } from "../../core/overlays.js";
import { all, get } from "../../core/registry.js";
import { ticketActions } from "../operations/actions.js";
import { STATE_MENU_FOOTER, stateItems } from "../operations/state.js";
import { linksOf } from "../presenter/head.js";
import { search } from "../presenter/search.js";
import { listRunners, searchTickets } from "../repository.js";
import { loadChoices } from "../../project/state.js";
import { getStore, ready } from "../store.js";
import { openTicket } from "../tabs.js";
import { runReason, runTerminal } from "../terminal.js";
import { openForm } from "../../ui/form/dialog.js";
import { claimLater } from "../../ui/keyboard.js";
import { pill } from "../../ui/components/pill.js";
import { mono } from "../../ui/components/text.js";
import { canOpen } from "../../ui/open-url.js";
import { radius, row, space, tokens, type } from "../../ui/theme.js";

const DEBOUNCE_MS = 200;
const MAX_TICKETS = 8;
const MAX_PAGE_TICKETS = 50;
const TITLES = { state: "Change state", move: "Move to", tickets: "Go to ticket" };
const PLACEHOLDERS = {
  root: "Search actions and tickets...",
  state: "Search states...",
  move: "Search runners...",
  tickets: "Search tickets...",
  ticket: "Search actions...",
};

/**
 * @typedef {{ page: "root" | "state" | "move" | "tickets" | "ticket", id: string | null,
 *   input?: any }} Page
 * @typedef {{ key: string, label: string, keys?: string, note?: string, reason?: string | null,
 *   current?: boolean, enter?: string, ticket?: { id: string, title: string, state: string },
 *   run?: (cx: any) => void }} Row
 */

/** @param {Row} r */
const usable = (r) => Boolean(r.run) && !r.reason && !r.current;

/** The rows whose label matches fuzzily, best first; ties keep their order. @param {Row[]} rows @param {string} q */
function filter(rows, q) {
  return rows
    .map((r) => ({ r, s: fuzzyScore(q, r.label) }))
    .filter((x) => x.s !== null)
    .sort((a, b) => (b.s ?? 0) - (a.s ?? 0))
    .map((x) => x.r);
}

/** Once Herdr was started anew it takes Tab to go to its next field, before any listener hears it, and the
 *  palette is deaf. In this key context around the field Tab is the palette's: the later binding wins. */
const PALETTE = "BakersPalette";
const TAB = "bakers.palette.tab";

/** How far outside the palette a press still lands on the frame Herdr draws around a window. */
const FRAME_PX = 8;

/** True for a press within FRAME_PX outside the palette's box: Herdr's frame, not the pane behind.
 *  @param {{ local_position?: { x: number, y: number }, bounds?: { width: number, height: number } }} e */
function onFrame(e) {
  const p = e?.local_position;
  const b = e?.bounds;
  if (!p || !b) return false;
  return (
    p.x >= -FRAME_PX && p.x <= b.width + FRAME_PX && p.y >= -FRAME_PX && p.y <= b.height + FRAME_PX
  );
}

/** keys.json's spelling with the last letter upper case: cmd-shift-o reads cmd-shift-O. @param {string} k */
const keyLabel = (k) => k.replace(/-([a-z])$/, (_m, c) => `-${c.toUpperCase()}`);

export default class Actions {
  /** @type {import("gpui-kit").FocusHandle} init sets it before the first render */
  handle = /** @type {any} */ (null);
  /** @type {Page[]} each page with its own field */
  stack = [{ page: "root", id: null }];
  /** The highlighted row's key; render keeps it on a usable row. @type {string | null} */
  hot = null;
  /** True once the arrows moved the highlight; until then it follows the first usable row. */
  moved = false;
  /** Loaded tickets by identifier, as the panel loads them. @type {Map<string, any>} */
  details = new Map();
  /** Why a ticket did not load, by identifier. @type {Map<string, string>} */
  failures = new Map();
  /** The runners of the moved ticket's project for Move to; null until loaded. @type {any[] | null} */
  runners = null;
  /** @type {string | null} the ticket whose project's runners are loaded */
  runnersOf = null;
  runnersServed = true;
  /** The server search's tickets for the current text. @type {any[]} */
  remote = [];
  /** Counts keystrokes; a server search answers only if no newer keystroke came. */
  seq = 0;
  /** True once the palette closed; a late refocus then does nothing. */
  closed = false;
  /** True after the first layout, which takes the keyboard; a later resize leaves it. */
  mounted = false;

  /** @param {unknown} _props @param {import("gpui-kit").AsyncContext} cx */
  init(_props, cx) {
    this.handle = cx.focus_handle();
    cx.bind_keys([{ keystroke: "tab", action: TAB, context: `${PALETTE} > Input` }]);
    const p = /** @type {any} */ (props()) ?? {};
    const id = p.ticket ?? null;
    this.stack = [{ page: "root", id, input: this.field("root") }];
    if (p.page === "tickets" || (p.page === "move" && id))
      this.stack.push({ page: p.page, id, input: this.field(p.page) });
    this.takeKeyboard();
    if (p.query) {
      this.input.set_value(p.query);
      this.schedule(cx);
    }
    if (id) this.load(id, cx);
    if (this.top().page === "move") this.loadRunners(cx);
    // New ticket, one of the commands, draws its project choice from the project list
    loadChoices().catch(() => null);
    cx.spawn(async (cx) => {
      await ready().catch(() => null);
      this.takeKeyboard();
      cx.notify();
    });
    claimLater(cx, () => this.takeKeyboard());
  }

  /** Focuses the front page's field. A window does not take the keyboard when it opens, and a
   *  focus before its first frame lands on nothing, so the first layout calls this again, as do
   *  ready() and the late claim (ui/keyboard.js), as Herdr's picker does; Esc reaches the palette only through its
   *  focused field. A press inside takes the keyboard back; a press outside closes the palette. */
  takeKeyboard() {
    if (!this.closed) this.input.focus();
  }

  /** A page's field: typing re-filters and, after a pause, searches the server.
   *  @param {Page["page"]} page */
  field(page) {
    const input = InputState.new({ placeholder: PLACEHOLDERS[page] });
    input.on("change", (_e, cx) => {
      this.hot = null;
      this.moved = false;
      this.schedule(cx);
      cx.notify();
    });
    return input;
  }

  /** The field of the page in front. */
  get input() {
    return this.top().input;
  }

  /** @returns {Page} */
  top() {
    return this.stack[this.stack.length - 1];
  }

  /** Takes what is known of a ticket, else reads it, once. @param {string} id @param {any} cx */
  load(id, cx) {
    if (this.details.has(id)) return;
    const cached = getStore().cached(id);
    if (cached) {
      this.details.set(id, cached);
      return;
    }
    cx.spawn(async (/** @type {any} */ cx) => {
      try {
        await ready();
        const d = await getStore().peek(id);
        if (!d?.ticket) throw new Error(`${id} was not found`);
        this.details.set(id, d);
      } catch (/** @type {any} */ e) {
        this.failures.set(id, classify(e)?.message ?? String(e));
      }
      cx.notify();
    });
  }

  /** @param {any} cx */
  loadRunners(cx) {
    const id = this.top().id ?? null;
    if (this.runners && this.runnersOf === id) return;
    this.runners = null;
    this.runnersOf = id;
    cx.spawn(async (/** @type {any} */ cx) => {
      try {
        await ready();
        // the ticket's own project: the list holds every project's tickets
        const found = await listRunners(await getStore().projectOf(id ?? ""));
        if (this.runnersOf === id) this.runners = found;
      } catch (e) {
        this.runners = [];
        this.runnersServed = classify(e)?.kind !== "api";
      }
      cx.notify();
    });
  }

  /** The server search runs after a pause in typing. @param {any} cx */
  schedule(cx) {
    const seq = ++this.seq;
    cx.timer.after(DEBOUNCE_MS, (/** @type {any} */ cx) => {
      if (seq === this.seq) this.searchRemote(seq, cx);
    });
  }

  /** @param {number} seq @param {any} cx */
  searchRemote(seq, cx) {
    const q = this.input.value().trim();
    const page = this.top().page;
    if (!q || (page !== "root" && page !== "tickets")) return;
    cx.spawn(async (/** @type {any} */ cx) => {
      try {
        const found = (await searchTickets(q)).map(search);
        if (seq !== this.seq) return;
        this.remote = found;
        cx.notify();
      } catch {
        // The store's matches stay; the server search only adds closed and older tickets.
      }
    });
  }

  /** Opens a page over this one, with its own field; this page keeps its text for the way back.
   *  @param {Page} page @param {any} cx */
  push(page, cx) {
    this.stack.push({ ...page, input: this.field(page.page) });
    this.input.focus();
    this.hot = null;
    this.moved = false;
    this.remote = [];
    if (page.page === "ticket" && page.id) this.load(page.id, cx);
    if (page.page === "move") this.loadRunners(cx);
  }

  /** Back to the page below, with its text; false on the first page. */
  pop() {
    if (this.stack.length < 2) return false;
    this.stack.pop();
    this.input.focus();
    this.hot = null;
    this.moved = false;
    this.remote = [];
    return true;
  }

  close() {
    this.closed = true;
    closeOverlay(/** @type {any} */ (props())?.overlay);
  }

  /** @param {any[] | undefined} action @param {any} cx */
  perform(action, cx) {
    this.close();
    if (action) void perform(action, cx);
  }

  /** Runs a key command as its key does. @param {string} name */
  command(name) {
    this.close();
    void get("command", name)?.run("", { width: 0, left: 0 });
  }

  /** A ticket's actions; Change state and Move to open their pages. @param {string} id @returns {Row[]} */
  actionRows(id) {
    const d = this.details.get(id);
    if (!d) {
      const failure = this.failures.get(id);
      return [
        failure
          ? { key: "action-failure", label: failure }
          : { key: "action-loading", label: `Loading ${id}...` },
      ];
    }
    const runs = { runs: d.runs ?? [], claim_machine: d.ticket?.claim_machine ?? null };
    const reason = runReason(runs, runTerminal(id, d.ticket?.id));
    const rows = ticketActions(d, reason).map((a) => ({
      key: `action-${a.key}`,
      label: a.label,
      keys: a.keys,
      reason: a.reason ?? null,
      enter: a.step || a.key === "move" ? "Open" : "Run",
      run:
        a.step || a.key === "move"
          ? (/** @type {any} */ cx) => this.push({ page: a.step ?? "move", id }, cx)
          : (/** @type {any} */ cx) => this.perform(a.action, cx),
    }));
    // the header cuts off what has no room
    const links = linksOf(d.ticket).filter((l) => canOpen(l.url));
    return [
      ...rows,
      ...links.map(({ label, url }, i) => ({
        key: `action-link-${i}`,
        label: `Open ${label}`,
        run: (/** @type {any} */ cx) => this.perform(["web.open", url], cx),
      })),
    ];
  }

  /** The matching tickets, the store's and the server's, an exact identifier first; on the tickets
   *  page an empty field lists the store's. @param {string} q @param {number} max @returns {Row[]} */
  ticketRows(q, max) {
    const byId = new Map();
    for (const t of [...getStore().records(), ...this.remote])
      if (!byId.has(t.id)) byId.set(t.id, t);
    const exact = q.toLowerCase();
    return [...byId.values()]
      .map((t) => ({
        t,
        s:
          t.id.toLowerCase() === exact
            ? Number.POSITIVE_INFINITY
            : fuzzyScore(q, `${t.id} ${t.title ?? ""}`),
      }))
      .filter((x) => x.s !== null)
      .sort((a, b) => (b.s ?? 0) - (a.s ?? 0))
      .slice(0, max)
      .map(({ t }) => ({
        key: `ticket-${t.id}`,
        label: `${t.id} ${t.title ?? ""}`,
        enter: "Open ticket",
        ticket: { id: t.id, title: t.title ?? "", state: t.state ?? "" },
        run: () => {
          this.close();
          openTicket(t.id);
        },
      }));
  }

  /** @param {string} id @returns {Row[]} */
  runnerRows(id) {
    if (!this.runners) return [{ key: "runner-loading", label: "Loading runners..." }];
    if (!this.runnersServed)
      return [{ key: "runner-none", label: "The runner list needs the bakers API." }];
    if (!this.runners.length) return [{ key: "runner-none", label: "No runner in this project." }];
    return this.runners.map((c) => {
      const uuid = c.uuid ?? c.id;
      const name = c.name ?? uuid;
      return {
        key: `runner-${uuid}`,
        label: name,
        note: [c.machine, c.online === false ? "offline" : null].filter(Boolean).join(", "),
        enter: "Move",
        run: () => {
          this.close();
          openForm("move", { ticket: id, runner: uuid, name });
        },
      };
    });
  }

  /** @returns {{ title: string | null, rows: Row[] }[]} */
  sections() {
    const q = this.input.value().trim();
    const { page, id } = this.top();
    if (page === "state" && id) {
      const rows = stateItems(id, this.details.get(id)?.ticket?.state ?? "").map((s) => ({
        key: `state-${s.key}`,
        label: s.label,
        current: s.current,
        enter: "Change state",
        run: (/** @type {any} */ cx) => this.perform(s.action, cx),
      }));
      return [{ title: null, rows: filter(rows, q) }];
    }
    if (page === "move" && id) return [{ title: null, rows: filter(this.runnerRows(id), q) }];
    if (page === "tickets") return [{ title: null, rows: this.ticketRows(q, MAX_PAGE_TICKETS) }];
    if (page === "ticket" && id) {
      const rows = this.actionRows(id);
      return [{ title: id, rows: this.details.has(id) ? filter(rows, q) : rows }];
    }
    const out = [];
    if (id) {
      const rows = this.actionRows(id);
      out.push({ title: id, rows: this.details.has(id) ? filter(rows, q) : rows });
    }
    const bound = keys();
    const commands = all("command")
      .filter((c) => c.label)
      .map((c) => {
        const k = bound.find((b) => b.action === `bakers.${c.id}`)?.keys;
        return {
          key: `cmd-${c.id}`,
          label: c.label,
          keys: k ? keyLabel(k) : undefined,
          enter: c.id === "goto" ? "Open" : "Run",
          run:
            c.id === "goto"
              ? (/** @type {any} */ cx) => this.push({ page: "tickets", id }, cx)
              : () => this.command(c.id),
        };
      });
    /** @param {any} p a contribution (palette.rows) */
    const rowsOf = (p) =>
      p.rows(q).map((/** @type {any} */ r) => ({
        key: r.key,
        label: r.label,
        reason: r.reason,
        run: (/** @type {any} */ cx) => this.perform(r.action, cx),
      }));
    const others = all("palette.rows");
    const more = others.filter((p) => !p.group).flatMap(rowsOf);
    out.push({ title: "Bakers", rows: filter([...commands, ...more], q) });
    for (const p of others.filter((p) => p.group))
      out.push({ title: p.group, rows: filter(rowsOf(p), q) });
    if (q) out.push({ title: "Tickets", rows: this.ticketRows(q, MAX_TICKETS) });
    return out.filter((s) => s.rows.length);
  }

  /** The highlight: the first usable row, or the one the arrows chose while it stays usable.
   *  @param {Row[]} rows */
  pick(rows) {
    const kept = this.moved ? rows.find((r) => r.key === this.hot) : null;
    return kept && usable(kept) ? kept.key : (rows.find(usable)?.key ?? null);
  }

  /** @param {number} dir */
  move(dir) {
    const rows = this.sections()
      .flatMap((s) => s.rows)
      .filter(usable);
    const n = rows.length;
    if (!n) return;
    const i = rows.findIndex((r) => r.key === this.hot);
    this.hot = rows[i < 0 ? (dir > 0 ? 0 : n - 1) : (i + dir + n) % n].key;
    this.moved = true;
  }

  /** Opens the actions of the highlighted ticket, on Tab and Right; false on any other row. @param {any} cx */
  ticketActions(cx) {
    const id = this.hotRow()?.ticket?.id;
    if (id) this.push({ page: "ticket", id }, cx);
    return Boolean(id);
  }

  /** @returns {Row | undefined} the highlighted row, built afresh */
  hotRow() {
    return this.sections()
      .flatMap((s) => s.rows)
      .find((x) => x.key === this.hot);
  }

  /** Runs the highlighted row, checked again now: a run that ended since the render runs nothing. @param {any} cx */
  choose(cx) {
    const r = this.hotRow();
    if (r?.run && usable(r)) r.run(cx);
  }

  /** @param {Record<string, import("gpui-kit").Color>} t */
  header(t) {
    const { page, id } = this.top();
    const bar = h_flex()
      .id("actions-target")
      .gap(space.inline)
      .items_center()
      .map(type.meta)
      .text_color(t.muted);
    const back =
      this.stack.length > 1 ? (/** @type {any} */ el) => el.child(div().child("‹")) : null;
    if (page === "state" || page === "move")
      return bar
        .when(Boolean(back), back ?? ((el) => el))
        .child(mono(id ?? ""))
        .child(div().text_color(t.foreground).child(`› ${TITLES[page]}`));
    if (page === "tickets")
      return bar
        .when(Boolean(back), back ?? ((el) => el))
        .child(div().text_color(t.foreground).child(TITLES.tickets));
    if (!id) return bar.child(div().child("No ticket in front"));
    const tk = this.details.get(id)?.ticket ?? getStore().byId(id);
    return bar
      .when(Boolean(back), back ?? ((el) => el))
      .child(mono(id))
      .child(
        div()
          .flex_1()
          .min_w(0)
          .truncate()
          .text_color(t.foreground)
          .child(tk?.title ?? ""),
      )
      .child(pill(tk?.state ?? "", { tone: tk?.state }));
  }

  /** What Enter, Tab and Esc do now. @param {Row | undefined} hot */
  footer(hot) {
    return [
      hot && usable(hot) ? `↵ ${hot.enter ?? "Run"}` : null,
      hot?.ticket ? "Tab Actions" : null,
      this.stack.length > 1 ? "Esc Back" : "Esc Close",
    ]
      .filter(Boolean)
      .join(" · ");
  }

  /** @param {Record<string, import("gpui-kit").Color>} t @param {Row} r */
  row(t, r) {
    const ok = usable(r);
    const tk = r.ticket;
    const el = h_flex()
      .id(r.key)
      .gap(space.inline)
      .px(space.inline)
      .py(space.inline_xs)
      .rounded(radius.xs)
      .items_center()
      .when(r.key === this.hot, (el) => el.bg(t.selected))
      .when(!ok, (el) => el.text_color(t.muted))
      .when(ok, (el) =>
        el
          .cursor_pointer()
          .hover((s) => s.bg(t.hover))
          .on_click((_e, cx) => {
            this.hot = r.key;
            this.choose(cx);
            cx.notify();
          }),
      );
    if (tk)
      return el
        .child(mono(tk.id))
        .child(div().flex_1().min_w(0).truncate().child(tk.title))
        .child(
          div()
            .map(type.meta)
            .text_color(t.muted)
            .child(tk.state ?? ""),
        );
    return el
      .child(div().child(r.label))
      .child(
        div()
          .flex_1()
          .min_w(0)
          .truncate()
          .map(type.meta)
          .when(Boolean(r.reason), (el) => el.child(r.reason ?? "")),
      )
      .when(Boolean(r.note), (el) =>
        el.child(
          div()
            .map(type.meta)
            .child(r.note ?? ""),
        ),
      )
      .when(Boolean(r.current), (el) => el.child(div().child("current")))
      .when(Boolean(r.keys), (el) => el.child(mono(r.keys ?? "")));
  }

  render() {
    const t = tokens();
    const sections = this.sections();
    const rows = sections.flatMap((s) => s.rows);
    this.hot = this.pick(rows);
    const hot = rows.find((r) => r.key === this.hot);
    return (
      v_flex()
        .id("actions")
        .w(480)
        .h_full()
        .p(space.inline)
        .gap(space.inline_xs)
        .bg(t.popover)
        .rounded(radius.sm) // as its frame, which a square ground would cover at the corners
        .map(type.body)
        .track_focus(this.handle)
        .key_context(PALETTE)
        .on_action(TAB, (_e, cx) => {
          if (this.ticketActions(cx)) cx.notify();
        })
        .on_size_change(() => {
          if (this.mounted) return;
          this.mounted = true;
          this.takeKeyboard();
        })
        // A press Herdr's window gets would drag it. A press off the field would leave the
        // keyboard nowhere, so the field takes it back; its own press still places the caret.
        .on_mouse_down("left", (_e, cx) => {
          this.takeKeyboard();
          cx.stop_propagation();
        })
        // A press behind gives the keyboard to that pane, where Esc would land: close instead. A
        // press on Herdr's frame around the palette is outside it too and only takes the
        // keyboard back.
        .on_mouse_down_out((e) => {
          if (this.closed) return;
          if (onFrame(e)) return this.takeKeyboard();
          pressedPast(props()?.overlay);
          this.close();
        })
        .on_key_down((e, cx) => {
          if (e.key === "escape") {
            if (!this.pop()) this.close();
          } else if (e.key === "down") this.move(1);
          else if (e.key === "up") this.move(-1);
          else if (e.key === "enter") this.choose(cx);
          else if (e.key === "right") {
            if (!this.ticketActions(cx)) return;
          } else if (e.key === "backspace" && !this.input.value() && this.pop()) {
            // went back a page
          } else return;
          cx.stop_propagation();
          cx.notify();
        })
        .child(this.header(t))
        .child(
          h_flex()
            .id("actions-field")
            .h(row.bar_sm)
            .px(space.inline)
            .items_center()
            .rounded(radius.sm)
            .border(2)
            .border_color(t.accent)
            .bg(t.surface)
            .text_color(t.foreground)
            .child(Input.new(this.input).w_full()),
        )
        .child(
          v_flex()
            .id("actions-rows")
            .flex_1()
            .min_h(0)
            .overflow_y_scrollbar()
            .text_color(t.foreground)
            .children(
              sections.flatMap((s) => [
                ...(s.title
                  ? [
                      div()
                        .id(`actions-section-${s.title}`)
                        .px(space.inline)
                        .pt(space.inline_xs)
                        .map(type.meta)
                        .text_color(t.muted)
                        .child(s.title),
                    ]
                  : []),
                ...s.rows.map((r) => this.row(t, r)),
              ]),
            ),
        )
        .when(this.top().page === "state", (el) =>
          el.child(div().map(type.meta).text_color(t.muted).child(STATE_MENU_FOOTER)),
        )
        .child(div().map(type.meta).text_color(t.muted).child(this.footer(hot)))
    );
  }
}
