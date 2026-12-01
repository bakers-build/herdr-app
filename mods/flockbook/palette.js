// palette: the cmd-K palette (view "palette", a dialog Herdr centres; Esc and a click beside it close it). On top,
// the tickets that need you (the Tickets page's Needs you; Enter goes where you answer); then the ticket in front
// (the ticket page's, else the run the chat shows): open it, answer, change it; then going places.
// As Raycast's: the field always types (filters, finds tickets too); Enter runs the selected row; ⌘K on a ticket row
// opens that ticket's actions, a second level; a row ending in "…" opens its page; Backspace in an empty field goes
// back a level (Esc closes: Herdr closes a dialog on Esc itself). Writes go through the bakers CLI, as the cards' do.
import { div } from "gpui-kit";
import { v_flex, h_flex, Input, InputState } from "gpui-base";
import {
  props,
  shared,
  setShared,
  closeOverlay,
  openOverlay,
  exec,
  notify,
  terminals,
  agents,
  settings,
  nextCommand,
} from "herdr";
import { rows, findRow, openDetail, why, light, refresh, actions } from "./bk/data.js";
import { call } from "./bk/cli.js";
import {
  showAsks,
  showOverview,
  leaveDetail,
  shownScreen,
  currentTerminal,
  activeTab,
  canSwitchView,
  setTabView,
  screenFor,
  KEY_DETAIL,
  tokens,
} from "./state.js";

/** @typedef {import("./types.js").Row} Row */
/** One row of the palette: a ticket's action, a ticket, a page to go to. `off`: why it cannot run now.
 *  @typedef {{ id: string, label: string, tag?: string, hint?: string | null, keys?: string, off?: string | null,
 *    page?: string, ticket?: string, dot?: string, run?: (cx: import("gpui-kit").Context) => unknown }} Item */
/** @typedef {{ title: string | null, items: Item[] }} Section */
/** A page of the stack: the field, the selected row (`at`), the first line shown (`off`).
 *  @typedef {{ page: string, input: import("gpui-base").InputState, at: number, off?: number, ticket: string | null }} Page */
/** @typedef {Item | false | null | ""} MaybeItem */

export const KEY_PALETTE = "flockbook.palette"; // the open palette's overlay id
export const KEY_SWITCHER = "bakers-switcher.overlay"; // the ticket switcher's: one of the two at a time
const STATES = ["qualification", "plan", "working", "review", "done", "cancelled"];
const W = 560,
  H = 760,
  ROW_H = 30,
  NEEDS = 6; // NEEDS: the most tickets the Needs you section lists
/** @type {import("gpui-kit").Color} */
const YELLOW = "#ffd60a"; // a plan or review to look at, as the sidebar's light

/** The ticket in front: the ticket page's, else the run the chat shows (an ended or CLI run's log, or its terminal). */
export function frontTicket() {
  const d = /** @type {import("./types.js").Detail | null | undefined} */ (shared(KEY_DETAIL));
  if (d?.identifier) return d.identifier;
  const s = shownScreen();
  if (s !== "chat" && s !== "tab") return null; // "tab": a run shown as its terminal
  const log = /** @type {{ identifier?: string } | null} */ (
    s === "chat" ? shared("bakers.chat.log") : null
  );
  if (log?.identifier) return log.identifier;
  const address = currentTerminal()?.address ?? null;
  return (terminals() ?? []).find((x) => x.address === address)?.labels?.["bakers.ticket"] ?? null;
}

/** Closes the palette when it is open; true if it was. */
export function closePalette() {
  const open = /** @type {string | null | undefined} */ (shared(KEY_PALETTE));
  if (!open) return false;
  setShared(KEY_PALETTE, null);
  closeOverlay(open);
  return true;
}

/** cmd-K: opens the palette. While it is open, ⌘K is the palette's own (the selected ticket's actions). An open
 *  ticket switcher closes first. */
export function togglePalette() {
  if (shared(KEY_PALETTE)) return;
  openPalette();
}

/** The palette, on its first page or on `page` ("needs", "tickets", "new": ⌘⇧I, ⌘⇧O, ⌘⇧N; Backspace goes to the first). */
/** @param {string | null} [page] */
export function openPalette(page = null) {
  closePalette();
  const sw = /** @type {string | null | undefined} */ (shared(KEY_SWITCHER));
  if (sw) {
    setShared(KEY_SWITCHER, null);
    closeOverlay(sw);
  }
  setShared(
    KEY_PALETTE,
    openOverlay({
      mod: "flockbook",
      props: { view: "palette", ticket: frontTicket(), page },
      kind: "dialog",
      width: W,
      height: H,
    }),
  );
}

/** A bakers write, its outcome as a notification, then the lists again. */
/** @param {string} done @param {() => Promise<unknown>} fn */
async function write(done, fn) {
  try {
    await fn();
    notify({ title: done, level: "success", timeout: 4000 });
  } catch (/** @type {any} */ e) {
    notify({ title: `Failed: ${done}`, body: String(e?.message ?? e), level: "error" });
  }
  refresh(true).catch(() => null);
}

/** @returns {Row[]} */
const allTickets = () => {
  /** @type {Set<string>} */
  const seen = new Set();
  return [...rows({ project: null }), ...rows({ project: null, which: "all" })].filter(
    (r) => !seen.has(r.identifier) && seen.add(r.identifier),
  );
};
// The ticket of a tab's run: its agent's terminal label.
/** @param {import("herdr").TabInfo | null} tab */
const tabTicket = (tab) => {
  const a = (tab && agents().find((x) => x.tab === tab.id)) ?? null;
  return a
    ? ((terminals() ?? []).find((x) => x.address === a.address)?.labels?.["bakers.ticket"] ?? null)
    : null;
};
/** @param {string} q @param {unknown[]} texts */
const matches = (q, ...texts) =>
  !q ||
  texts.some((s) =>
    String(s ?? "")
      .toLowerCase()
      .includes(q),
  );
/** @type {Record<string, string>} */
const PLACEHOLDER = {
  needs: "Filter the tickets that need you…",
  ticket: "Filter its actions…",
  root: "Search actions and tickets…",
  tickets: "Search tickets…",
  state: "Filter states…",
  freeze: "Enter freezes it",
  cancel: "Why? Enter cancels the run",
  new: "Title of the new ticket",
};

export class PaletteView {
  /** @type {number | undefined} */
  fit;

  /** @param {import("gpui-kit").Context} cx */
  constructor(cx) {
    this.ticket = props()?.ticket ?? null;
    this.handle = cx?.focus_handle?.();
    /** @type {Page[]} */
    this.stack = [];
    this.closed = false;
    this.mounted = false;
    this.push("root", this.ticket);
    if (PLACEHOLDER[props()?.page]) this.push(props().page);
    // A dialog's first focus can land before it holds the keyboard: claim again later, as the switcher's picker does.
    cx?.timer?.after?.(600, () => this.takeKeyboard());
    // ⌘K reaches the mod as its key command (keys.json); while the palette is open it opens the selected ticket's actions.
    cx?.spawn?.(async (cx) => {
      for (;;) {
        const c = await nextCommand();
        if (this.closed) return;
        if (c === "actions" && this.openActions()) cx.notify();
      }
    });
  }

  /** @returns {Page} */
  top() {
    return this.stack[this.stack.length - 1];
  }
  takeKeyboard() {
    if (!this.closed) this.top().input.focus();
  }

  // A page; `ticket`: the ticket its actions act on (a page opened from one keeps it).
  /** @param {string} page @param {string | null} [ticket] */
  push(page, ticket = this.top()?.ticket ?? null) {
    const input = InputState.new({ placeholder: PLACEHOLDER[page] });
    // at -1: the first item that can run, found when drawn.
    input.on("change", (_e, cx) => {
      const p = this.top();
      p.at = -1;
      p.off = 0;
      cx.notify();
    });
    this.stack.push({ page, input, at: -1, ticket });
    this.takeKeyboard();
  }

  /** ⌘K: the selected row's ticket's actions; false when the row is no ticket. */
  openActions() {
    const it = this.items()[this.top().at];
    if (!it?.ticket) return false;
    this.push("ticket", it.ticket);
    return true;
  }

  pop() {
    if (this.stack.length < 2) return false;
    this.stack.pop();
    this.takeKeyboard();
    return true;
  }

  // Herdr closes the dialog (Esc, a click beside it, closeOverlay): forget it, give the keyboard back.
  close() {
    this.closed = true;
    if (shared(KEY_PALETTE) === props()?.overlay) setShared(KEY_PALETTE, null);
    this.handle?.release?.();
  }

  dismiss() {
    if (this.closed) return;
    this.close();
    closeOverlay(props()?.overlay);
  }

  /** @returns {Row | null} */
  row() {
    const id = this.top().ticket;
    return id
      ? (findRow(id) ??
          /** @type {Row} */ ({
            identifier: id,
            project: {
              id:
                /** @type {import("./types.js").Detail | null | undefined} */ (shared(KEY_DETAIL))
                  ?.project ?? null,
              name: "",
            },
            labels: /** @type {string[]} */ ([]),
          }))
      : null;
  }

  // A ticket's actions. `off`: why it cannot run now (shown dim, Enter does nothing). `front`: the ticket in front;
  // while its run shows, "Show run" becomes "Show run as terminal" (or as chat).
  /** @param {Row} r @param {boolean} [front] @returns {Item[]} */
  ticketItems(r, front = false) {
    const id = r.identifier,
      w = why(r),
      canRun = Boolean(r.run || r.terminal || r.cli);
    const tab = /** @type {import("herdr").TabInfo} */ (activeTab()),
      s = shownScreen();
    const inRun =
      front && (s === "chat" || s === "tab") && canSwitchView(tab) && tabTicket(tab) === id;
    const asTerm = inRun && screenFor(tab) === "tab";
    /** @type {MaybeItem[]} */
    const items = [
      { id: "t-ticket", label: "Show ticket", run: () => openDetail(r, "ticket") },
      inRun
        ? {
            id: "t-view",
            label: asTerm ? "Show run as chat" : "Show run as terminal",
            keys: "⌃`",
            run: () => setTabView(tab, asTerm ? "chat" : "terminal"),
          }
        : {
            id: "t-run",
            label: "Show run",
            off: canRun ? null : "No run right now",
            run: () => openDetail(r, "run"),
          },
      {
        id: "t-answer",
        label: "Answer",
        hint: w,
        off: w ? null : "Nothing waits",
        run: () => openDetail(r, "ask"),
      },
      r.attention === "plan_ready" && {
        id: "t-approve",
        label: "Approve plan",
        hint: "moves it to working",
        run: () => write(`${id}: plan approved`, () => actions.approvePlan(id)),
      },
      { id: "t-state", label: "Change state…", hint: r.state, page: "state" },
      r.frozen
        ? {
            id: "t-freeze",
            label: "Unfreeze",
            run: () =>
              write(`${id} unfrozen`, () =>
                call("tool_api__bakers_ticket_update", { ticket: id, frozen: false }),
              ),
          }
        : {
            id: "t-freeze",
            label: "Freeze…",
            hint: r.run ? "cancels its run" : null,
            page: "freeze",
          },
      { id: "t-cancel", label: "Cancel run…", off: r.run ? null : "No open run", page: "cancel" },
      { id: "t-copy", label: "Copy identifier", hint: id, run: (cx) => cx.write_to_clipboard(id) },
      r.branch && {
        id: "t-branch",
        label: "Copy branch",
        hint: r.branch,
        run: (cx) => cx.write_to_clipboard(/** @type {string} */ (r.branch)),
      },
      {
        id: "t-web",
        label: "Open in bakers",
        run: () =>
          call("tool_api__bakers_ticket_read", { ticket: id })
            .then((tk) => tk?.url && exec("open", [tk.url]))
            .catch(() => null),
      },
    ];
    return /** @type {Item[]} */ (items.filter(Boolean));
  }

  // The tickets that wait for you, as the Tickets page's Needs you. An agent at a dialog is answered in its run's
  // chat (the chat's answer card, for a herdr CLI run too); a question, plan or review in the ticket's Ask tab.
  /** @param {boolean} [all] @returns {Item[]} */
  needItems(all = false) {
    return rows({ project: null })
      .filter((r) => why(r))
      .slice(0, all ? undefined : NEEDS)
      .map((r) => ({
        id: `n-${r.identifier}`,
        ticket: r.identifier,
        tag: r.identifier,
        label: r.title,
        hint: why(r),
        dot: light(r) === "blocked" ? "blocked" : "waiting",
        run: () =>
          openDetail(
            r,
            r.terminal?.status === "blocked" || r.cli?.status === "blocked" ? "run" : "ask",
          ),
      }));
  }

  /** @param {Row} r @returns {Item} */
  ticketRow(r) {
    return {
      id: `k-${r.identifier}`,
      ticket: r.identifier,
      label: r.title,
      tag: r.identifier,
      hint: r.project?.name,
      run: () => openDetail(r, "ticket"),
    };
  }

  // The page's sections: [{ title, items }]; an item { id, label, tag?, hint?, keys?, off?, page? | run? }.
  /** @returns {Section[]} */
  sections() {
    const p = this.top(),
      q = p.input.value().trim().toLowerCase();
    const r = this.row(),
      id = r?.identifier;
    /** @param {Item[]} items */
    const keep = (items) => items.filter((x) => matches(q, x.label, x.tag, x.hint));
    if (p.page === "ticket") {
      const row = /** @type {Row} */ (r);
      return [
        { title: `${id}${row.title ? ` · ${row.title}` : ""}`, items: keep(this.ticketItems(row)) },
      ];
    }
    if (p.page === "needs") {
      const items = keep(this.needItems(true));
      return [{ title: `Needs you · ${items.length}`, items }];
    }
    if (p.page === "tickets") {
      return [
        {
          title: null,
          items: allTickets()
            .filter((x) => matches(q, x.identifier, x.title, x.project?.name))
            .slice(0, 60)
            .map((x) => this.ticketRow(x)),
        },
      ];
    }
    if (p.page === "state") {
      return [
        {
          title: `${id}: new state`,
          items: keep(
            STATES.map((s) => ({
              id: `s-${s}`,
              label: s.charAt(0).toUpperCase() + s.slice(1),
              off: s === /** @type {Row} */ (r).state ? "current" : null,
              run: () =>
                write(`${id} → ${s}`, () =>
                  call("tool_api__bakers_ticket_transition", { ticket: id, state: s }),
                ),
            })),
          ),
        },
      ];
    }
    if (p.page === "freeze") {
      return [
        {
          title: null,
          items: [
            {
              id: "f-go",
              label: `Freeze ${id}`,
              hint: /** @type {Row} */ (r).run ? "Its run is cancelled" : null,
              run: () =>
                write(`${id} frozen`, () =>
                  call("tool_api__bakers_ticket_update", { ticket: id, frozen: true }),
                ),
            },
          ],
        },
      ];
    }
    if (p.page === "cancel") {
      const reason = p.input.value().trim();
      return [
        {
          title: null,
          items: [
            {
              id: "c-go",
              label: `Cancel the run of ${id}`,
              off: reason ? null : "Type a reason",
              run: () =>
                write(`${id}: run cancelled`, () =>
                  call("tool_api__bakers_run_cancel", { ticket: id, reason }),
                ),
            },
          ],
        },
      ];
    }
    if (p.page === "new") {
      const title = p.input.value().trim();
      const proj = this.newProject();
      return [
        {
          title: null,
          items: [
            {
              id: "n-go",
              label: proj ? `Create in ${proj.name || "this project"}` : "Create",
              off: !proj
                ? "No project known: open one of its tickets first"
                : title
                  ? null
                  : "Type a title",
              run: () =>
                this.create(title, /** @type {{ id: string | null, name: string }} */ (proj)),
            },
          ],
        },
      ];
    }
    const out = [{ title: "Needs you", items: keep(this.needItems()) }];
    if (r)
      out.push({
        title: `${id}${r.title ? ` · ${r.title}` : ""}`,
        items: keep(this.ticketItems(r, true)),
      });
    out.push({
      title: "Go to",
      items: keep(
        [
          { id: "g-needs", label: "Needs you…", keys: "⌘⇧I", page: "needs" },
          { id: "g-goto", label: "Go to ticket…", keys: "⌘⇧O", page: "tickets" },
          { id: "g-asks", label: "Asks", keys: "⌘⇧A", run: () => showAsks() },
          {
            id: "g-tickets",
            label: "Tickets",
            keys: "⌘⇧T",
            run: () => {
              leaveDetail();
              showOverview();
            },
          },
          { id: "g-new", label: "New ticket…", keys: "⌘⇧N", page: "new" },
        ].filter(Boolean),
      ),
    });
    if (q)
      out.push({
        title: "Tickets",
        items: allTickets()
          .filter((x) => matches(q, x.identifier, x.title))
          .slice(0, 8)
          .map((x) => this.ticketRow(x)),
      });
    return out.filter((s) => s.items.length);
  }

  // A new ticket goes to the project of the ticket in front, else the Tickets list's filter.
  newProject() {
    const r = this.row();
    if (r?.project?.id) return r.project;
    const pid = /** @type {string | null | undefined} */ (shared("flockbook.tickets.project"));
    return pid
      ? (allTickets().find((x) => x.project?.id === pid)?.project ?? { id: pid, name: "" })
      : null;
  }

  /** @param {string} title @param {{ id: string | null, name: string }} proj */
  create(title, proj) {
    void write(`New ticket: ${title}`, async () => {
      const t = await call("tool_api__bakers_ticket_create", {
        title,
        workflow: "bb_work",
        project: proj.id,
      });
      const ident = t?.identifier ?? t?.ticket?.identifier;
      if (ident)
        openDetail(
          /** @type {Row} */ ({
            identifier: ident,
            title,
            project: proj,
            labels: /** @type {string[]} */ ([]),
          }),
          "ticket",
        );
    });
  }

  items() {
    return this.sections().flatMap((s) => s.items);
  }

  // The next item that can run (an off one is only shown).
  /** @param {number} by */
  move(by) {
    const list = this.items(),
      p = this.top();
    for (let i = 0, at = p.at; i < list.length; i++) {
      at = (at + by + list.length) % list.length;
      if (!list[at].off) {
        p.at = at;
        return;
      }
    }
  }

  /** @param {import("gpui-kit").Context} cx */
  choose(cx) {
    const it = this.items()[this.top().at];
    if (!it || it.off) return;
    if (it.page) {
      this.push(it.page);
      return;
    }
    this.dismiss();
    /** @type {NonNullable<Item["run"]>} */ (it.run)(cx);
  }

  /** @param {import("gpui-kit").Context} _cx */
  render(_cx) {
    const t = tokens(),
      p = this.top(),
      secs = this.sections(),
      back = this.stack.length > 1;
    if (p.at < 0)
      p.at = Math.max(
        0,
        secs.flatMap((s) => s.items).findIndex((x) => !x.off),
      );
    // The lines (headings and items) and the window of those that fit, which keeps the selection in view.
    /** @type {{ head?: string, it?: Item, i?: number }[]} */
    const lines = [];
    let n = 0;
    for (const s of secs) {
      if (s.title) lines.push({ head: s.title });
      for (const it of s.items) lines.push({ it, i: n++ });
    }
    if (p.at >= n) p.at = Math.max(0, n - 1);
    const sel = Math.max(
      0,
      lines.findIndex((l) => l.i === p.at),
    );
    const want = sel > 0 && lines[sel - 1].head ? sel - 1 : sel; // the first item of a section shows its heading too
    const fit = this.fit ?? 20;
    let off = Math.min(p.off ?? 0, want);
    if (sel >= off + fit) off = sel - fit + 1;
    p.off = Math.max(0, off);
    const shown = lines.slice(p.off, p.off + fit);

    /** @param {{ head?: string, it?: Item, i?: number }} l */
    const line = (l) => {
      if (l.head)
        return div()
          .id(`pal-h-${l.head}`)
          .h(ROW_H)
          .px(10)
          .flex()
          .items_end()
          .pb(4)
          .text_size(11)
          .font_semibold()
          .text_color(t.muted)
          .truncate()
          .child(l.head);
      const it = /** @type {Item} */ (l.it),
        on = l.i === p.at,
        dot = it.dot === "blocked" ? t.blocked : it.dot ? YELLOW : null;
      return h_flex()
        .id(`pal-${it.id}`)
        .h(ROW_H)
        .px(10)
        .gap(10)
        .items_center()
        .rounded(7)
        .text_size(13)
        .when(on, (el) => el.bg(t.selected))
        .when(!it.off, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)))
        .on_click((_e, cx) => {
          p.at = /** @type {number} */ (l.i);
          this.choose(cx);
          cx.notify();
        })
        .when(Boolean(dot), (el) =>
          el.child(
            div()
              .size(8)
              .flex_none()
              .rounded(4)
              .bg(/** @type {import("gpui-kit").Color} */ (dot)),
          ),
        )
        .when(Boolean(it.tag), (el) =>
          el.child(
            div()
              .w(104)
              .flex_none()
              .font_family("Menlo")
              .text_size(11.5)
              .text_color(t.muted)
              .child(/** @type {string} */ (it.tag)),
          ),
        )
        .child(
          div()
            .flex_1()
            .min_w(0)
            .truncate()
            .text_color(it.off ? t.dim : t.foreground)
            .child(it.label),
        )
        .when(Boolean(it.off || it.hint), (el) =>
          el.child(
            div()
              .flex_none()
              .max_w(200)
              .truncate()
              .text_size(11.5)
              .text_color(dot ?? t.dim)
              .child(/** @type {string} */ (it.off || it.hint)),
          ),
        )
        .when(Boolean(it.keys), (el) =>
          el.child(
            div()
              .flex_none()
              .font_family("Menlo")
              .text_size(11)
              .text_color(t.muted)
              .child(/** @type {string} */ (it.keys)),
          ),
        );
    };

    return v_flex()
      .id("palette")
      .track_focus(this.handle)
      .size_full()
      .p(8)
      .gap(6)
      .bg(t.popover)
      .on_size_change((size, cx) => {
        if (!this.mounted) {
          this.mounted = true;
          this.takeKeyboard();
        }
        // The rows that fit: the height (reported unzoomed) less the field, the footer and the padding.
        const z = Number(settings?.()?.zoom) > 0 ? Number(settings().zoom) : 1;
        const fit = Math.max(6, Math.floor(((size?.height ?? 0) / z - 90) / (ROW_H + 1)));
        if (fit !== this.fit) {
          this.fit = fit;
          cx?.notify?.();
        }
      })
      .on_key_down((e, cx) => {
        if (e.key === "escape") this.dismiss();
        else if (
          e.key === "k" &&
          (e.modifiers?.platform || /** @type {Record<string, any>} */ (e.modifiers)?.command)
        ) {
          if (!this.openActions()) return;
        } else if (e.key === "down") this.move(1);
        else if (e.key === "up") this.move(-1);
        else if (e.key === "enter") this.choose(cx);
        else if (e.key === "backspace" && !p.input.value() && this.pop()) {
          /* went back a page */
        } else return;
        cx.stop_propagation();
        cx.notify();
      })
      .child(
        h_flex()
          .id("pal-field")
          .h(36)
          .px(10)
          .flex_none()
          .items_center()
          .rounded(8)
          .border(1)
          .border_color(t.accent)
          .bg(t.background)
          .text_size(14)
          .text_color(t.foreground)
          .child(Input.new(p.input).w_full()),
      )
      .child(
        v_flex()
          .id("pal-rows")
          .flex_1()
          .min_h(0)
          .gap(1)
          .when(!lines.length, (el) =>
            el.child(
              div()
                .p(10)
                .text_size(13)
                .text_color(t.muted)
                .child(
                  p.page === "needs" && !p.input.value()
                    ? "Nothing waits for you."
                    : "Nothing matches",
                ),
            ),
          )
          .children(shown.map(line)),
      )
      .child(
        h_flex()
          .flex_none()
          .pt(2)
          .justify_center()
          .gap(14)
          .text_size(11.5)
          .text_color(t.dim)
          .child("↑↓ select")
          .child("↵ run")
          .when(Boolean(this.items()[p.at]?.ticket), (el) => el.child("⌘K actions"))
          .when(back, (el) => el.child("⌫ back"))
          .child("esc close"),
      );
  }
}
