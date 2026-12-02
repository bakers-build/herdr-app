// ticket/view/switcher: Ctrl+Tab between tickets, as over9k's switcher does between agents (the route
// ticket.switcher). The tickets come from the Bakery's ticket feed (ticket/store.js bakery): the ones opened here
// most recently first, then needs you, running, the rest. While Ctrl is held, Ctrl+Tab and Ctrl+Shift+Tab
// move (its own command loop: bakers.switcher, bakers.switcher:prev); letting go of Ctrl lands. Enter and a
// click land too, Esc closes. Landing opens the ticket's run chat (terminal.keep gives a run terminal a tab), else
// Needs you (a ticket that waits) or the Tickets screen.
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import {
  run,
  props,
  closeOverlay,
  theme,
  shared,
  setShared,
  nextCommand,
  terminals,
  agents,
} from "herdr";
import { bakery } from "../store.js";
import { chatOn } from "../../shell/store.js";
import { asked } from "../../shell/state.js";
import { cliAgents } from "../../core/terminal.js";
import { flockIcon } from "../../ui/theme.js";

// The Bakery feed's rows (ticket/store.js bakery): the fields read here.
/** @typedef {{
 *   identifier: string, title: string, state: string, branch: string | null, changed: number | null,
 *   project: { id: string | null, name: string } | null, attention: string | null,
 *   run: { number: number | null, state: string } | null,
 * }} Row */
/** @typedef {{ scope?: string, rows: Row[] }} TicketData */
/** The run's agent: a Herdr app terminal, or a herdr CLI agent (cli: true, then `pane`).
 *  @typedef {{ address: string | null, pane?: string, status: string | null, cli: boolean }} Term */
/** @typedef {{ r: Row, term: Term | null }} Item */
/** @typedef {Record<string, import("gpui-kit").Color>} Theme */

const RECENT = "bakers-switcher.recent";
const SWITCHER = "bakers-switcher.overlay"; // its open overlay id (the palette closes it)
const RED = "#ff453a",
  YELLOW = "#ffd60a";

// The run's agent: a Herdr app terminal with the bakers label, else a herdr CLI agent in the
// ticket's worktree (core/terminal.js cliAgents).
/** @param {Row} r
 *  @returns {Term | null} */
const terminalOf = (r) => {
  const t = terminals().find(
    (x) => x?.state === "live" && x?.labels?.["bakers.ticket"] === r.identifier,
  );
  if (t) return { address: t.address, status: t.status ?? null, cli: false };
  const c = r.branch ? cliAgents().find((a) => a.cwd.endsWith(`/${r.branch}`)) : null;
  return c ? { address: null, pane: c.pane, status: c.status, cli: true } : null;
};
/** @param {Row} r
 *  @param {Term | null} term */
const why = (r, term) => (term?.status === "blocked" ? "blocked" : (r.attention ?? null));
/** @type {Record<string, string>} */
const WHY_TEXT = {
  blocked: "waits for you",
  question: "asked a question",
  plan_ready: "plan ready",
  review: "ready for review",
};
/** @type {Record<string, string>} */
const STATUS_TEXT = { working: "working", idle: "idle", done: "done" };
/** @param {Item} x */
function stateText(x) {
  const w = why(x.r, x.term);
  if (w) return WHY_TEXT[w] ?? w;
  if (x.term)
    return `${STATUS_TEXT[/** @type {string} */ (x.term.status)] ?? x.term.status ?? "live"}${x.term.cli ? " · CLI" : ""}`;
  return x.r.run ? (x.r.run.state === "running" ? "running" : x.r.run.state) : x.r.state;
}
/** @param {Row} r
 *  @param {Term | null} term */
const rank = (r, term) => {
  const w = why(r, term);
  if (w === "blocked" || w === "question") return 0;
  if (w === "plan_ready") return 1;
  if (w === "review") return 2;
  return r.run || term ? 3 : 4;
};

// The ticket of the chat shown now, from its terminal's label.
function currentTicket() {
  const address = /** @type {string | undefined} */ (
    shared("bakery.agent") ?? agents().find((a) => a.focused)?.address
  );
  return terminals().find((x) => x.address === address)?.labels?.["bakers.ticket"] ?? null;
}

function list() {
  const cur = currentTicket();
  const recent = /** @type {string[]} */ (shared(RECENT) ?? []);
  const rows = /** @type {Row[]} */ (
    /** @type {TicketData | null} */ (bakery.data("mine"))?.rows ?? []
  ).map((r) => ({ r, term: terminalOf(r) }));
  const pos = (/** @type {Item} */ x) => {
    if (x.r.identifier === cur) return -1;
    const i = recent.indexOf(x.r.identifier);
    return i < 0 ? 1e6 : i;
  };
  return rows.sort(
    (a, b) =>
      pos(a) - pos(b) ||
      rank(a.r, a.term) - rank(b.r, b.term) ||
      (b.r.changed ?? 0) - (a.r.changed ?? 0),
  );
}

/** @param {string} id */
function remember(id) {
  setShared(
    RECENT,
    [id, .../** @type {string[]} */ (shared(RECENT) ?? []).filter((x) => x !== id)].slice(0, 30),
  );
}

/** @param {string} child */
function showScreen(child) {
  setShared("bakery.screen", child);
  run("layout.select", { stack: "screen", child });
}

/** @param {Item} x */
function land(x) {
  remember(x.r.identifier);
  if (x.term?.cli || !x.term) {
    // No terminal in this app: the ticket page opens it (focusPending; an ended run's log as its chat).
    setShared("bakers.open.request", x.r.identifier);
  } else if (x.term) {
    const a = agents().find((y) => y.address === /** @type {Term} */ (x.term).address && y.tab);
    if (a) {
      asked({ tab: a.tab, terminal: x.term.address ?? undefined });
      if (a.space) run("space.select", { id: a.space });
      run("tab.select", { id: a.tab });
      setShared("bakery.agent", x.term.address);
      run("agent.focus", { terminal: x.term.address });
      showScreen(chatOn() ? "chat" : "tab"); // the chat view is an experiment
    } else {
      // No tab yet: give it one; focusPending shows its chat once the tab is there.
      run("terminal.keep", { terminal: x.term.address });
      setShared("bakers.pendingFocus", { address: x.term.address, at: Date.now() });
    }
  }
}

export default class Switcher extends View {
  /** @param {import("gpui-shell").Props | undefined} _props @param {import("gpui-kit").AsyncContext} cx */
  init(_props, cx) {
    // One of the two at a time: the cmd-K palette (bakery) closes when the switcher opens, and back.
    const pal = shared("bakery.palette");
    if (pal) {
      setShared("bakery.palette", null);
      closeOverlay(/** @type {string} */ (pal));
    }
    /** @type {import("gpui-kit").FocusHandle} */
    this.handle = cx.focus_handle();
    this.handle.focus();
    /** @type {Item[]} */
    this.items = list();
    const first = this.items[0] && this.items[0].r.identifier === currentTicket();
    /** @type {number} */
    this.at = first && this.items.length > 1 ? 1 : 0;
    /** @type {boolean} */
    this.done = false;
    cx.spawn(async (cx) => {
      for (;;) {
        const c = await nextCommand();
        if (c === "focus") this.handle.focus();
        else if (c === "switcher" || c === "switcher:prev") {
          this.move(c === "switcher" ? 1 : -1);
          cx.notify();
        }
      }
    });
    // Recorded last: an init that throws leaves no overlay id behind to block the switcher keys.
    setShared(SWITCHER, props()?.overlay ?? null);
  }

  // Gives the keyboard back when the switcher goes, however it closes (Esc, a landing, overlay.close).
  // Without it Herdr's shortcuts all went dead once (2026-11-30): the keyboard stayed with a closed view.
  close() {
    if (shared(SWITCHER) === props()?.overlay) setShared(SWITCHER, null);
    this.handle?.release?.();
  }

  /** @param {number} by */
  move(by) {
    const n = this.items.length;
    if (n) this.at = (this.at + by + n) % n;
  }

  go() {
    if (this.done) return;
    this.done = true;
    const x = this.items[this.at];
    this.handle?.release?.();
    closeOverlay(props()?.overlay);
    if (x) land(x);
  }

  /** @param {Item} x
   *  @param {Theme} t */
  mark(x, t) {
    const w = why(x.r, x.term);
    if (w === "blocked" || w === "question") return div().size(8).flex_none().rounded(4).bg(RED);
    if (w) return div().size(8).flex_none().rounded(4).bg(YELLOW);
    if (x.term?.status === "working")
      return svg(flockIcon("spinner")).size(12).flex_none().text_color(t.working).spin(900);
    // The server says it runs, but no agent of it is in reach: a steady dot, not a spinner.
    if (!x.term && x.r.run?.state === "running")
      return div().size(8).flex_none().rounded(4).bg(t.done);
    return div().size(10).flex_none().rounded(5).border(1.3).border_color(t.dim);
  }

  /** @param {import("gpui-kit").Context} _cx */
  render(_cx) {
    const t = /** @type {Theme} */ (theme());
    const d = /** @type {TicketData | null} */ (bakery.data("mine"));
    return (
      v_flex()
        .id("switcher")
        .track_focus(this.handle)
        .size_full()
        .p(6)
        .gap(1)
        .bg(t.popover)
        .text_size(13)
        // Lands when Ctrl is let go, only if it was held (Ctrl+Tab). Opened with ⌘⇧K or a click it stays
        // open: Cmd does not count, so letting go of ⌘⇧K does not land.
        .on_modifiers_changed((e) => {
          if (e.modifiers.control) {
            this.held = true;
            return;
          }
          if (this.held) this.go();
        })
        .on_key_down((e, cx) => {
          if (e.key === "enter") this.go();
          else if (e.key === "escape") {
            this.done = true;
            this.handle?.release?.();
            closeOverlay(props()?.overlay);
          } else if (
            e.key === "down" ||
            (e.key === "tab" && !e.modifiers?.shift && !e.modifiers?.control)
          )
            this.move(1);
          else if (
            e.key === "up" ||
            (e.key === "tab" && e.modifiers?.shift && !e.modifiers?.control)
          )
            this.move(-1);
          else return;
          cx.notify();
        })
        .child(
          h_flex()
            .px(10)
            .pt(4)
            .pb(6)
            .gap(8)
            .items_center()
            .child(
              div()
                .flex_1()
                .text_size(12)
                .font_semibold()
                .text_color(t.muted)
                .child(`Tickets · ${d?.scope === "all" ? "all" : "my conductors"}`),
            )
            .child(div().text_size(11.5).text_color(t.dim).child(`${this.items.length}`)),
        )
        .child(
          v_flex()
            .id("sw-list")
            .flex_1()
            .min_h(0)
            .gap(1)
            .overflow_y_scrollbar()
            .when(!this.items.length, (el) =>
              el.child(
                div()
                  .p(10)
                  .text_color(t.muted)
                  .child(d ? "No open tickets" : "Loading tickets… (the Bakery layout loads them)"),
              ),
            )
            .children(
              this.items.map((x, i) =>
                h_flex()
                  .id(`sw-${x.r.identifier}`)
                  .h(34)
                  .px(10)
                  .gap(10)
                  .items_center()
                  .rounded(7)
                  .when(i === this.at, (el) => el.bg(t.selected))
                  .hover((s) => s.bg(t.hover))
                  .on_click(() => {
                    this.at = i;
                    this.go();
                  })
                  .child(h_flex().w(14).flex_none().justify_center().child(this.mark(x, t)))
                  .child(
                    div()
                      .w(104)
                      .flex_none()
                      .font_family("Menlo")
                      .text_size(11.5)
                      .text_color(t.muted)
                      .child(x.r.identifier),
                  )
                  .child(
                    div().flex_1().min_w(0).truncate().text_color(t.foreground).child(x.r.title),
                  )
                  .child(
                    div()
                      .flex_none()
                      .w(118)
                      .truncate()
                      .text_size(11.5)
                      .text_color(why(x.r, x.term) ? t.blocked : t.muted)
                      .child(stateText(x)),
                  )
                  .child(
                    div()
                      .flex_none()
                      .max_w(110)
                      .truncate()
                      .text_size(11.5)
                      .text_color(t.dim)
                      .child(x.r.project?.name ?? ""),
                  ),
              ),
            ),
        )
        .child(
          h_flex()
            .pt(6)
            .pb(2)
            .justify_center()
            .gap(14)
            .text_size(11.5)
            .text_color(t.dim)
            .child("↑↓ or Tab")
            .child("Enter opens")
            .child("Ctrl+Tab: let go to land")
            .child("Esc"),
        )
    );
  }
}
