// ask/view/screen: the Asks screen (sidebar "Asks", and the ticket page's Ask tab). Two kinds of cards, newest first:
// - agents that wait at a dialog (a permission prompt, a question), answered with hc keys or text, as in
//   herdr-agent-ask; a bakers run terminal (label bakers.ticket) shows its ticket on the card.
// - bakers tickets that wait on the person, from the Bakery's ticket feed (ticket/store.js bakery):
//   question (answer = a comment, then the label Question off and unfreeze), plan_ready (Approve plan =
//   move to working), review (information only).
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, TextareaState, Textarea } from "gpui-base";
import { run, theme, shared, exec, agents, setShared, settings } from "herdr";
import { Engine } from "../engine.js";
import { isCli, read, probe, keys, sendText } from "../../core/terminal.js";
import { perform } from "../../core/actions.js";
import { SPIN_MS } from "../../ui/motion.js";
import { bakery } from "../../ticket/store.js";
import { KEY_DETAIL, KEY_FOCUS, KEY_OPEN_REQUEST } from "../../ticket/state.js";
import { KEY_AGENT, asked, showScreen } from "../../shell/state.js";
import { chatOn } from "../../shell/store.js";
import { readState, update, stillAsking, liveTerminal, age, asksOn } from "../state.js";
import {
  midPath,
  wizardOn,
  declinedOn,
  waitingTickets,
  questionOf,
  excerpt,
  SOURCE,
  parseQuestion,
  answerBody,
} from "../model.js";

/** @typedef {import("../model.js").Ask} Ask
 *  @typedef {import("../model.js").Row} Row
 *  @typedef {import("../model.js").Option} Option
 *  @typedef {import("../model.js").Probe} Probe
 *  @typedef {import("../../ui/theme.js").Theme} Theme
 *  @typedef {import("../model.js").TicketData} TicketData
 *  @typedef {import("../../ticket/model.js").Detail} Detail
 *  @typedef {import("gpui-kit").Context} Context
 *  @typedef {import("gpui-kit").Element} Element
 *  @typedef {import("gpui-kit").Color} Color */

/** What a delivery ends with: the terminal's last probe, or a several-question dialog (wizard).
 *  @typedef {{ state?: string | null, msg?: string, turn?: number, wizard?: boolean } | null} Landed */

/** What a ticket card knows of its comment (this.comments).
 *  @typedef {{ loading?: boolean, comment?: import("../model.js").Comment | null, error?: string }} CommentState */

/** What a ticket card knows of its writes (this.writes).
 *  @typedef {{ busy?: boolean, error?: string }} WriteState */

const SETTLE_MS = 8000;
const MOD = "mods/bakers/ask";
const icon = (/** @type {string} */ name) => `${MOD}/icons/${name}.svg`;
// One color, one meaning: orange needs your answer, yellow is a plan to approve, grey is information
// only. Blue stays for selection and the main action.
/** @type {Record<string, string>} */
const KIND = {
  APPROVAL: "blocked",
  DECISION: "blocked",
  QUESTION: "blocked",
  STOPPED: "blocked",
  UNCLEAR: "muted",
};
/** @type {Record<string, [string, (t: Theme) => Color]>} */
const TICKET_KIND = {
  question: ["QUESTION", (t) => t.blocked],
  plan_ready: ["PLAN", () => "#ffd60a"],
  review: ["REVIEW", (t) => t.muted],
};
const TWO_COLUMNS_AT = 1000; // layout width (zoom taken out) from which agents and tickets sit side by side
const one = (/** @type {string | null | undefined} */ s) => (s ?? "").replace(/\s+/g, " ").trim();
const DAY = 86400000;
const KEY_PROJECT = "bakers.ask.project"; // the Asks screen's project chip (null: every project)

export default class Asks extends View {
  /** @param {import("gpui-shell").Props | undefined} _props @param {import("gpui-kit").AsyncContext} cx */
  init(_props, cx) {
    /** @type {number} */
    this.width = 0; // the page's width as on_size_change reports it (unzoomed)
    /** @type {Engine} */
    this.engine = new Engine();
    /** @type {string | null} */
    this.other = null;
    /** @type {string} */
    this.otherText = "";
    /** @type {InputState} */
    this.input = InputState.new({ placeholder: "Type a different answer, Enter to send" });
    this.input.on("change", (_e, cx) => {
      this.otherText = this.input.value();
      cx.notify();
    });
    this.input.on("submit", (_e, cx) => {
      const ask = readState().asks.find((a) => a.id === this.other);
      if (ask && this.otherText.trim()) this.sendText(ask, this.otherText.trim(), cx);
    });
    // bakers: the comment each card shows (by identifier:attention:changed), the open answer box,
    // the writes under way or failed, the cards handled here until the next bakers poll drops them.
    /** @type {Map<string, CommentState>} */
    this.comments = new Map();
    /** @type {string | null} */
    this.answering = null;
    /** @type {TextareaState} */
    this.reply = TextareaState.new({ placeholder: "Your answer (Markdown)", rows: 4 });
    this.reply.on("submit", (_e, cx) => {
      const row = waitingTickets(bakery.data("mine")).find((r) => this.key(r) === this.answering);
      if (row) this.sendReply(row, cx);
    });
    /** @type {Map<string, WriteState>} */
    this.writes = new Map();
    /** @type {Map<string, Record<number, string>>} */
    this.picks = new Map(); // ticket card key -> { [question n]: option key }
    /** @type {{ k: string, until: number } | null} */
    this.armed = null; // { k, until }: the ticket whose Approve plan was clicked once, for 4 s
    /** @type {Set<string>} */
    this.hidden = new Set();
    // The ticket cards' comments load from the timer, not from render (a task spawned while drawing never ran).
    const loadAll = (/** @type {Context} */ cx) => {
      for (const r of waitingTickets(bakery.data("mine"))) this.load(r, cx);
    };
    // Asks off (an experiment): no agent screen is read and nothing loads in the background.
    cx.timer.after(50, (cx) => {
      if (!asksOn()) return;
      loadAll(cx);
      cx.notify();
    });
    cx.timer.every(2000, (cx) => {
      if (!asksOn()) return;
      this.engine.tick(cx);
      loadAll(cx);
      cx.notify();
    });
  }

  /** @param {string} id
   *  @param {Partial<Ask>} patch */
  set(id, patch) {
    update((s) => {
      const a = s.asks.find((x) => x.id === id);
      if (a) Object.assign(a, patch);
    });
  }
  /** @param {Ask} ask */
  stale(ask) {
    this.set(ask.id, { state: "stale", note: "Resolved in terminal", ended_at: Date.now() });
  }

  // --- agent dialogs (herdr-agent-ask's delivery, without the decisions log) ---

  /** @param {Ask} ask */
  async wizard(ask) {
    const tabs = wizardOn(await read(ask.address));
    if (!tabs) return false;
    this.set(ask.id, {
      state: "pending",
      wizard: true,
      options: [],
      recommended: null,
      chosen: null,
      answer: null,
      error: null,
      question: `${tabs.length} questions in one dialog: ${tabs.join(" · ")}.`,
    });
    return true;
  }

  /** @param {string} address */
  probe(address) {
    return probe(address);
  }

  /** @param {string} address
   *  @param {(ms: number) => Promise<void>} sleep
   *  @param {(g: Probe) => boolean} done
   *  @param {number} [ms] */
  async settle(address, sleep, done, ms = SETTLE_MS) {
    const until = Date.now() + ms;
    for (;;) {
      const g = await this.probe(address);
      if (!g || g.state === "gone" || done(g) || Date.now() >= until) return g;
      await sleep(400);
    }
  }

  // Press the option's number; Enter only if the same dialog is still there. stillAsking re-checks the
  // terminal first, so a card never answers a dialog that is gone or another run's.
  /** @param {Ask} ask
   *  @param {Option} option
   *  @param {Context} cx */
  answer(ask, option, cx) {
    if (!stillAsking(ask)) return this.stale(ask);
    const sentTurn = liveTerminal(ask.address)?.turn ?? ask.turn ?? 0;
    this.set(ask.id, {
      state: "sending",
      answer: option.label,
      chosen: option,
      error: null,
      sent_turn: sentTurn,
      sent_at: Date.now(),
    });
    const same = (/** @type {Probe} */ g) =>
      g.state === "blocked" && g.msg === ask.msg && g.turn <= sentTurn;
    this.deliver(ask, cx, async (sleep) => {
      if (await this.wizard(ask)) return { wizard: true };
      // A herdr CLI dialog: check again, right now, that the same prompt is on the screen.
      if (isCli(ask.address)) {
        const g0 = await probe(ask.address);
        if (g0?.state !== "blocked" || (ask.msg && g0.msg !== ask.msg))
          throw new Error("The prompt changed. Look at the terminal.");
      }
      let r = await keys(ask.address, String(option.n));
      if (r.code !== 0) throw new Error(one(r.stderr) || "Could not press the key");
      let g = await this.settle(ask.address, sleep, (g) => !same(g), 1500);
      if (g && same(g)) {
        if (await this.wizard(ask)) return { wizard: true };
        r = await keys(ask.address, "enter");
        if (r.code !== 0) throw new Error(one(r.stderr) || "Could not press Enter");
        g = await this.settle(ask.address, sleep, (g) => !same(g));
      }
      return g;
    });
  }

  // Free text into the dialog (Claude Code's question dialog takes typed text as its answer).
  /** @param {Ask} ask
   *  @param {string} text
   *  @param {Context} cx */
  sendText(ask, text, cx) {
    if (!stillAsking(ask)) return this.stale(ask);
    const sentTurn = liveTerminal(ask.address)?.turn ?? ask.turn ?? 0;
    this.set(ask.id, {
      state: "sending",
      answer: text,
      chosen: { text },
      error: null,
      sent_turn: sentTurn,
      sent_at: Date.now(),
    });
    this.other = null;
    this.input.set_value("");
    this.otherText = "";
    const taken = (/** @type {Probe} */ g) =>
      g.turn > sentTurn || !(g.state === "blocked" && g.msg === ask.msg);
    this.deliver(ask, cx, async (sleep) => {
      if (isCli(ask.address)) {
        const g0 = await probe(ask.address);
        if (g0?.state !== "blocked" || (ask.msg && g0.msg !== ask.msg))
          throw new Error("The prompt changed. Look at the terminal.");
      }
      const r = await sendText(ask.address, text);
      if (r.code !== 0) throw new Error(one(r.stderr) || "Could not send the answer");
      return this.settle(ask.address, sleep, taken);
    });
  }

  /** @param {Ask} ask
   *  @param {Context} cx
   *  @param {(sleep: (ms: number) => Promise<void>) => Promise<Landed>} act */
  deliver(ask, cx, act) {
    cx.spawn(async (cx) => {
      const sleep = (/** @type {number} */ ms) =>
        /** @type {Promise<void>} */ (new Promise((res) => cx.timer.after(ms, () => res())));
      try {
        const g = await act(sleep);
        if (g?.wizard) return;
        if (g && g.state === "blocked" && g.msg === ask.msg)
          throw new Error(
            "Not delivered: the agent did not react. Retry sends it again, or answer in the terminal.",
          );
        if (declinedOn(await read(ask.address))) {
          this.set(ask.id, {
            state: "stale",
            note: "Declined in terminal",
            ended_at: Date.now(),
            answer: null,
          });
          return;
        }
        this.set(ask.id, { state: "delivered", answered_at: Date.now(), error: null });
      } catch (/** @type {any} */ e) {
        this.set(ask.id, { state: "failed", error: String(e?.message ?? e) });
      } finally {
        cx.notify();
      }
    });
  }

  /** @param {Ask} ask
   *  @param {Context} cx */
  retry(ask, cx) {
    const t = liveTerminal(ask.address);
    if (t && ask.sent_turn != null && (t.turn ?? 0) > ask.sent_turn)
      return this.set(ask.id, {
        state: "delivered",
        answered_at: Date.now(),
        error: null,
        note: "Picked up late",
      });
    if (ask.chosen?.text) return this.sendText(ask, ask.chosen.text, cx);
    if (ask.chosen) return this.answer(ask, /** @type {Option} */ (ask.chosen), cx);
    this.set(ask.id, { state: "pending", error: null });
  }

  /** @param {string} address
   *  @param {string | null} _pane */
  openTerminal(address, _pane) {
    // A herdr CLI run: focus its pane in the herdr CLI (this app does not show it).
    if (isCli(address)) {
      exec("herdr", ["agent", "focus", address.slice(4)]).catch(() => null);
      return true;
    }
    if (!address || !liveTerminal(address)) return false;
    // The run's chat (its terminal while the chat is off); a terminal without a tab gets one first (terminal.keep).
    const a = agents().find((x) => x.address === address && x.tab);
    if (a) {
      asked({ tab: a.tab, terminal: address });
      if (a.space) run("space.select", { id: a.space });
      run("tab.select", { id: a.tab });
      setShared(KEY_AGENT, address);
      run("agent.focus", { terminal: address });
      showScreen(chatOn() ? "chat" : "tab");
    } else {
      run("terminal.keep", { terminal: address });
      setShared(KEY_FOCUS, { address, at: Date.now() });
    }
    return true;
  }

  // --- bakers tickets ---

  /** @param {Row} row */
  key(row) {
    return `${row.identifier}:${row.attention}:${row.changed ?? ""}`;
  }

  // Reads the comment a ticket card shows, once per ticket change.
  /** @param {Row} row
   *  @param {Context} cx */
  load(row, cx) {
    const k = this.key(row);
    if (this.comments.has(k)) return;
    this.comments.set(k, { loading: true });
    const type = SOURCE[/** @type {string} */ (row.attention)];
    cx.spawn(async (cx) => {
      try {
        const { comments: list } = await bakery.comments(
          row.identifier,
          type,
          row.attention === "question" ? 5 : 1,
        );
        const c = row.attention === "question" ? questionOf(list) : (list.at(-1) ?? null);
        this.comments.set(k, { comment: c });
      } catch (/** @type {any} */ e) {
        this.comments.set(k, { error: String(e?.message ?? e) });
      } finally {
        cx.notify();
      }
    });
  }

  // Runs the bakers writes in order; the card stays with its error when one fails.
  /** @param {Row} row
   *  @param {() => Promise<unknown>} send the bakers writes, in order
   *  @param {Context} cx
   *  @param {() => void} [after] */
  write(row, send, cx, after) {
    const k = this.key(row);
    this.writes.set(k, { busy: true });
    cx.spawn(async (cx) => {
      try {
        await send();
        this.writes.delete(k);
        this.hidden.add(k);
        update((s) => {
          s.answered.unshift({ id: k, at: Date.now() });
          s.answered = s.answered.slice(0, 60);
        });
        after?.();
      } catch (/** @type {any} */ e) {
        this.writes.set(k, { error: String(e?.message ?? e) });
      } finally {
        cx.notify();
      }
    });
  }

  /** @param {Row} row
   *  @param {Context} cx */
  sendReply(row, cx) {
    const body = this.reply.value().trim();
    if (!body) return;
    this.write(
      row,
      () => perform(["ticket.answer", row.identifier, body, "asks"]),
      cx,
      () => {
        this.answering = null;
        this.reply.set_value("");
      },
    );
  }

  // --- drawing: a page in the Bakery's style (the "asks" screen, and the ticket page's Ask tab) ---

  /** @param {Theme} t
   *  @param {string} text
   *  @param {Color} c */
  chip(t, text, c) {
    return div()
      .px(6)
      .h(18)
      .flex_none()
      .flex()
      .items_center()
      .rounded(5)
      .text_size(10.5)
      .font_semibold()
      .bg(c)
      .text_color(String(t.background).length > 7 ? "#0b0f14" : t.background)
      .child(text);
  }

  /** @param {Theme} t
   *  @param {string} id
   *  @param {string | null} iconName
   *  @param {string} label
   *  @param {(cx: Context) => unknown} fn
   *  @param {boolean} [primary] */
  action(t, id, iconName, label, fn, primary = false) {
    return h_flex()
      .id(id)
      .h(28)
      .px(10)
      .gap(5)
      .items_center()
      .rounded(8)
      .flex_none()
      .text_size(12.5)
      .cursor_pointer()
      .border(1)
      .border_color(primary ? t.accent : t.border)
      .bg(primary ? t.accent : t.chrome)
      .text_color(primary ? (String(t.background).length > 7 ? "#0b0f14" : t.background) : t.muted)
      .hover((s) => (primary ? s.opacity(0.9) : s.bg(t.hover).text_color(t.foreground)))
      .on_click((_e, cx) => fn(cx))
      .when(Boolean(iconName), (el) =>
        el.child(svg(icon(/** @type {string} */ (iconName))).size(13)),
      )
      .child(label);
  }

  // A card's first line: the kind, the ticket (or the agent) and its title (a click opens it), where and
  // how long, and the × that dismisses the card.
  /** @param {Theme} t
   *  @param {string} id
   *  @param {Element} kind
   *  @param {string | null} ident
   *  @param {string | null | undefined} title
   *  @param {string} tip
   *  @param {() => unknown} onOpen
   *  @param {Element} right
   *  @param {((cx: Context) => unknown) | null} onDismiss */
  head(t, id, kind, ident, title, tip, onOpen, right, onDismiss) {
    return h_flex()
      .gap(10)
      .items_center()
      .child(kind)
      .child(
        h_flex()
          .id(`${id}-open`)
          .flex_1()
          .min_w(0)
          .gap(10)
          .items_center()
          .cursor_pointer()
          .tooltip(tip)
          .hover((s) => s.opacity(0.75))
          .on_click(() => onOpen())
          .when(Boolean(ident), (el) =>
            el.child(
              div()
                .flex_none()
                .font_family("Menlo")
                .text_size(12)
                .text_color(t.muted)
                .child(/** @type {string} */ (ident)),
            ),
          )
          .child(
            div()
              .flex_1()
              .min_w(0)
              .truncate()
              .font_semibold()
              .text_size(14)
              .text_color(t.foreground)
              .child(title ?? ""),
          ),
      )
      .child(right)
      .when(Boolean(onDismiss), (el) =>
        el.child(
          div()
            .id(`${id}-x`)
            .size(26)
            .flex_none()
            .rounded(6)
            .flex()
            .items_center()
            .justify_center()
            .text_color(t.muted)
            .cursor_pointer()
            .tooltip("Dismiss")
            .hover((s) => s.bg(t.hover).text_color(t.foreground))
            .on_click((_e, cx) => /** @type {(cx: Context) => unknown} */ (onDismiss)(cx))
            .child(svg(icon("x")).size(13)),
        ),
      );
  }

  /** @param {string} id
   *  @param {Theme} t
   *  @param {unknown} [error] */
  card(id, t, error) {
    return v_flex()
      .id(id)
      .w_full()
      .p(16)
      .gap(10)
      .rounded(12)
      .bg(t.raised)
      .border(1)
      .border_color(error ? t.blocked : t.border);
  }

  // An answer to pick: its number or letter as a key, the text (long paths shortened in the middle, the
  // whole text in the tooltip), a line of detail.
  /** @param {Theme} t
   *  @param {string} id
   *  @param {string | number} key
   *  @param {string} label
   *  @param {string | undefined} detail
   *  @param {boolean} on
   *  @param {boolean} busy
   *  @param {(cx: Context) => unknown} onPick
   *  @param {string | null} [tag] */
  option(t, id, key, label, detail, on, busy, onPick, tag = null) {
    const short = midPath(label);
    return h_flex()
      .id(id)
      .w_full()
      .min_h(34)
      .px(10)
      .py(7)
      .gap(10)
      .items_start()
      .rounded(8)
      .border(1)
      .border_color(on ? t.accent : t.border)
      .bg(on ? t.selected : t.hover)
      .when(short !== label, (el) => el.tooltip(label))
      .when(!busy, (el) =>
        el
          .cursor_pointer()
          .hover((s) => s.bg(t.selected))
          .on_click((_e, cx) => onPick(cx)),
      )
      .child(
        div()
          .size(20)
          .flex_none()
          .rounded(5)
          .flex()
          .items_center()
          .justify_center()
          .text_size(11)
          .font_semibold()
          .bg(t.selected)
          .text_color(t.foreground)
          .child(String(key)),
      )
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .gap(2)
          .pt(1)
          .child(div().w_full().text_size(13).text_color(t.foreground).child(short))
          .when(Boolean(detail), (el) =>
            el.child(
              div()
                .w_full()
                .text_size(11.5)
                .text_color(t.muted)
                .child(/** @type {string} */ (detail)),
            ),
          ),
      )
      .when(Boolean(tag), (el) =>
        el.child(
          div()
            .pt(2)
            .flex_none()
            .text_size(11)
            .text_color(t.accent)
            .child(/** @type {string} */ (tag)),
        ),
      );
  }

  // The ticket's page, on one of its tabs (ticket/state.js focusPending reads the request on its timer).
  /** @param {string} id
   *  @param {string} [tab] */
  openTicket(id, tab = "ticket") {
    setShared(KEY_OPEN_REQUEST, tab === "ticket" ? id : `${id}#${tab}`);
  }

  /** @param {Ask} ask
   *  @param {Theme} t
   *  @param {number} now
   *  @param {Row[]} tickets */
  agentCard(ask, t, now, tickets) {
    const sending = ask.state === "sending",
      failed = ask.state === "failed";
    const row = ask.ticket ? tickets.find((r) => r.identifier === ask.ticket) : null;
    const where = [row?.project?.name, age(now - ask.detected_at)].filter(Boolean).join(" · ");
    // An approval leads with what the agent wants to do; Claude Code's "Do you want to proceed?" says nothing.
    const generic = /^do you want to proceed\??$/i.test(one(ask.question));
    const headline =
      ask.kind === "APPROVAL" && ask.context
        ? ask.context
        : ask.question || (ask.enriched ? "Needs you in the terminal" : "Reading the dialog...");
    const second = headline !== ask.question && ask.question && !generic ? ask.question : null;
    const tip = [
      ask.run ? `run ${ask.run}` : null,
      isCli(ask.address) ? "herdr CLI" : "Herdr app",
      ask.agent,
    ]
      .filter(Boolean)
      .join(" · ");
    const open = () =>
      ask.ticket ? this.openTicket(ask.ticket, "run") : this.openTerminal(ask.address, ask.pane);
    const other =
      !sending &&
      !ask.wizard &&
      ask.kind !== "UNCLEAR" &&
      ask.kind !== "APPROVAL" &&
      ask.kind !== "STOPPED";
    const outside = isCli(ask.address) || !ask.ticket;
    // Several questions in one dialog: answered in the run, whose chat card takes them one by one (Herdr app).
    const inRun = ask.wizard && !isCli(ask.address);
    return this.card(`ask-${ask.id}`, t, failed)
      .child(
        this.head(
          t,
          `ask-${ask.id}`,
          this.chip(t, ask.kind, t[KIND[ask.kind] ?? "muted"]),
          ask.ticket,
          ask.ticket ? (row?.title ?? ask.agent) : ask.agent,
          tip,
          open,
          h_flex()
            .gap(6)
            .flex_none()
            .items_center()
            .when(sending, (el) =>
              el.child(
                svg("mods/workspace-chrome/spinner.svg")
                  .size(12)
                  .text_color(t.working)
                  .spin(SPIN_MS),
              ),
            )
            .child(div().text_size(12).text_color(t.muted).child(where)),
          sending ? null : () => this.set(ask.id, { state: "dismissed", ended_at: Date.now() }),
        ),
      )
      .child(div().w_full().text_size(14).text_color(t.foreground).child(midPath(headline)))
      .when(Boolean(second), (el) =>
        el.child(
          div()
            .w_full()
            .text_size(13)
            .text_color(t.muted)
            .child(/** @type {string} */ (second)),
        ),
      )
      .when(ask.options.length > 0 && ask.kind !== "UNCLEAR", (el) =>
        el.child(
          v_flex()
            .w_full()
            .gap(6)
            .children(
              ask.options.map((o, i) =>
                this.option(
                  t,
                  `opt-${ask.id}-${o.n}`,
                  o.n,
                  o.label,
                  o.detail,
                  ask.recommended === i,
                  sending,
                  (cx) => this.answer(ask, o, cx),
                  ask.recommended === i ? "recommended" : null,
                ),
              ),
            ),
        ),
      )
      .when(this.other === ask.id, (el) =>
        el.child(
          Input.new(this.input)
            .w_full()
            .h(34)
            .px(10)
            .rounded(8)
            .border(1)
            .border_color(t.accent)
            .bg(t.background)
            .text_size(13)
            .text_color(t.foreground),
        ),
      )
      .when(failed, (el) =>
        el.child(
          div()
            .text_size(12)
            .text_color(t.blocked)
            .child(ask.error ?? "Failed"),
        ),
      )
      .when(failed || other || outside || inRun, (el) =>
        el.child(
          h_flex()
            .gap(6)
            .items_center()
            .flex_wrap()
            .when(inRun, (el) =>
              el.child(
                this.action(t, `run-${ask.id}`, "send", "Answer in the run", () => open(), true),
              ),
            )
            .when(failed, (el) =>
              el.child(
                this.action(
                  t,
                  `retry-${ask.id}`,
                  "send",
                  "Retry",
                  (cx) => this.retry(ask, cx),
                  true,
                ),
              ),
            )
            .when(other, (el) =>
              el.child(
                this.action(
                  t,
                  `other-${ask.id}`,
                  "send",
                  this.other === ask.id ? "Cancel" : ask.options.length ? "Other answer" : "Answer",
                  (cx) => {
                    this.other = this.other === ask.id ? null : ask.id;
                    if (this.other) this.input.focus();
                    cx.notify();
                  },
                ),
              ),
            )
            .child(div().flex_1())
            .when(outside, (el) =>
              el.child(
                this.action(
                  t,
                  `open-${ask.id}`,
                  "terminal",
                  isCli(ask.address) ? "Show in herdr" : "Open terminal",
                  () => {
                    if (!this.openTerminal(ask.address, ask.pane))
                      this.set(ask.id, {
                        state: "stale",
                        note: "Agent closed",
                        ended_at: Date.now(),
                      });
                  },
                ),
              ),
            ),
        ),
      );
  }

  /** @param {Row} row
   *  @param {Theme} t
   *  @param {number} now
   *  @param {Context} _cx */
  ticketCard(row, t, now, _cx) {
    const k = this.key(row);
    /** @type {CommentState} */
    const c = this.comments.get(k) ?? { loading: true };
    const w = this.writes.get(k);
    const busy = Boolean(w?.busy);
    const [kind, color] = TICKET_KIND[/** @type {string} */ (row.attention)];
    const changed = Number(row.changed) || 0;
    const where = [row.project?.name, changed > 0 ? age(now - changed) : null]
      .filter(Boolean)
      .join(" · ");
    const tip = [
      row.state,
      row.run ? `run ${row.run.number ?? ""} ${row.run.state ?? ""}`.trim() : null,
    ]
      .filter(Boolean)
      .join(" · ");
    const body = c.loading
      ? "Reading the ticket..."
      : c.error
        ? `Could not read the comment: ${c.error}`
        : c.comment
          ? excerpt(c.comment.body, row.attention === "question" ? 14 : 6)
          : "No comment found.";
    const open = this.answering === k;
    // A "# Question" comment with choices: each question with its options to pick, the recommended one picked.
    const qs =
      row.attention === "question" && c.comment
        ? parseQuestion(c.comment.body).filter((q) => q.options.length)
        : [];
    if (qs.length && !this.picks.has(k))
      this.picks.set(
        k,
        Object.fromEntries(
          qs.map((q) => [q.n, (q.options.find((o) => o.recommended) ?? q.options[0]).key]),
        ),
      );
    /** @type {Record<number, string>} */
    const picked = this.picks.get(k) ?? {};
    const questions = v_flex()
      .w_full()
      .gap(12)
      .children(
        qs.map((q) =>
          v_flex()
            .w_full()
            .gap(6)
            .child(
              div()
                .w_full()
                .text_size(13.5)
                .font_semibold()
                .text_color(t.foreground)
                .child(`${q.n}. ${q.title}`),
            )
            .when(Boolean(q.text), (el) =>
              el.child(div().w_full().text_size(12.5).text_color(t.muted).child(q.text)),
            )
            .children(
              q.options.map((o) =>
                this.option(
                  t,
                  `q-${k}-${q.n}-${o.key}`,
                  o.key,
                  o.label,
                  o.detail,
                  picked[q.n] === o.key,
                  busy,
                  (cx) => {
                    this.picks.set(k, { ...picked, [q.n]: o.key });
                    cx.notify();
                  },
                  o.recommended ? "recommended" : null,
                ),
              ),
            ),
        ),
      );
    const armed = this.armed?.k === k && this.armed.until > now;
    const acts = !busy && (row.attention === "question" || row.attention === "plan_ready");
    return this.card(`tk-${k}`, t, w?.error)
      .child(
        this.head(
          t,
          `tk-${k}`,
          this.chip(t, kind, color(t)),
          row.identifier,
          row.title,
          tip,
          () => this.openTicket(row.identifier),
          h_flex()
            .gap(6)
            .flex_none()
            .items_center()
            .when(busy, (el) =>
              el.child(
                svg("mods/workspace-chrome/spinner.svg")
                  .size(12)
                  .text_color(t.working)
                  .spin(SPIN_MS),
              ),
            )
            .child(div().text_size(12).text_color(t.muted).child(where)),
          busy
            ? null
            : (cx) => {
                this.hidden.add(k);
                cx.notify();
              },
        ),
      )
      .when(!qs.length, (el) =>
        el.child(
          div()
            .w_full()
            .text_size(13)
            .text_color(c.error ? t.blocked : t.muted)
            .child(body),
        ),
      )
      .when(qs.length > 0, (el) => el.child(questions))
      .when(open, (el) =>
        el.child(
          Textarea.new(this.reply)
            .w_full()
            .min_h(96)
            .px(12)
            .py(8)
            .rounded(8)
            .border(1)
            .border_color(t.accent)
            .bg(t.background)
            .text_size(13)
            .text_color(t.foreground),
        ),
      )
      .when(Boolean(w?.error), (el) =>
        el.child(
          div()
            .text_size(12)
            .text_color(t.blocked)
            .child(/** @type {{ error: string }} */ (w).error),
        ),
      )
      .when(acts, (el) =>
        el.child(
          h_flex()
            .gap(6)
            .items_center()
            .flex_wrap()
            .when(qs.length > 0, (el) =>
              el.child(
                this.action(
                  t,
                  `sendq-${k}`,
                  "send",
                  "Send answers",
                  (cx) => {
                    const note = open ? this.reply.value() : "";
                    this.write(
                      row,
                      () =>
                        perform([
                          "ticket.answer",
                          row.identifier,
                          answerBody(qs, this.picks.get(k) ?? {}, note),
                          "asks",
                        ]),
                      cx,
                    );
                  },
                  true,
                ),
              ),
            )
            .when(qs.length > 0 && !open, (el) =>
              el.child(
                this.action(t, `note-${k}`, null, "Add a note", (cx) => {
                  this.answering = k;
                  this.reply.set_value("");
                  this.reply.focus();
                  cx.notify();
                }),
              ),
            )
            .when(row.attention === "question" && !qs.length, (el) =>
              el.child(
                open
                  ? this.action(
                      t,
                      `send-${k}`,
                      "send",
                      "Send answer",
                      (cx) => this.sendReply(row, cx),
                      true,
                    )
                  : this.action(
                      t,
                      `answer-${k}`,
                      "send",
                      "Answer",
                      (cx) => {
                        this.answering = k;
                        this.reply.set_value("");
                        this.reply.focus();
                        cx.notify();
                      },
                      true,
                    ),
              ),
            )
            .when(row.attention === "question" && open, (el) =>
              el.child(
                this.action(t, `cancel-${k}`, null, qs.length ? "No note" : "Cancel", (cx) => {
                  this.answering = null;
                  cx.notify();
                }),
              ),
            )
            // One click arms it, the second moves the ticket to working: a plan approval starts a coding run.
            .when(row.attention === "plan_ready", (el) =>
              el.child(
                this.action(
                  t,
                  `approve-${k}`,
                  "check",
                  armed ? "Click again to approve" : "Approve plan",
                  (cx) => {
                    if (!armed) {
                      this.armed = { k, until: Date.now() + 4000 };
                      cx.notify();
                      return;
                    }
                    this.armed = null;
                    this.write(
                      row,
                      () => perform(["ticket.approvePlan", row.identifier, "asks"]),
                      cx,
                    );
                  },
                  true,
                ),
              ),
            ),
        ),
      );
  }

  /** @param {Context} cx */
  render(cx) {
    const t = /** @type {Theme} */ (theme()),
      now = Date.now();
    const bakers = bakery.data("mine");
    const tickets = Array.isArray(bakers?.rows) ? bakers.rows : [];
    // On the ticket page (Ask tab) only that ticket's project; on the Asks screen a project chip may pick one.
    const detail = /** @type {Detail | null | undefined} */ (shared(KEY_DETAIL));
    const known = [...tickets, .../** @type {Row[]} */ (bakery.data("all")?.rows ?? [])];
    const projectOf = (/** @type {string} */ id) =>
      known.find((r) => r.identifier === id)?.project ?? null;
    const state = readState();
    const allAsks = state.asks.filter(
      (a) => a.state === "pending" || a.state === "sending" || a.state === "failed",
    );
    const allWaiting = waitingTickets(bakers).filter((r) => !this.hidden.has(this.key(r)));
    const projOfAsk = (/** @type {Ask} */ a) => (a.ticket ? projectOf(a.ticket) : null);
    const chosen = detail
      ? detail.project
      : /** @type {string | null} */ (shared(KEY_PROJECT) ?? null);
    const asks = allAsks.filter((a) => !chosen || projOfAsk(a)?.id === chosen);
    const waiting = allWaiting.filter((r) => !chosen || r.project?.id === chosen);
    const today =
      state.asks.filter((a) => a.state === "delivered" && now - (a.answered_at ?? 0) < DAY).length +
      (state.answered ?? []).filter((a) => now - a.at < DAY).length;
    const count = asks.length + waiting.length;
    const where = detail
      ? (known.find((r) => r.project?.id === detail.project)?.project?.name ?? "this project")
      : null;

    // The projects that have something waiting, for the chips (Asks screen only).
    /** @type {Map<string | null, { id: string | null, name: string, n: number }>} */
    const by = new Map();
    for (const p of [...allAsks.map(projOfAsk), ...allWaiting.map((r) => r.project)]) {
      const key = p?.id ?? null,
        e = by.get(key) ?? { id: key, name: p?.name ?? "No ticket", n: 0 };
      e.n++;
      by.set(key, e);
    }
    const chip = (
      /** @type {string | null} */ id,
      /** @type {string} */ label,
      /** @type {number} */ n,
    ) =>
      h_flex()
        .id(`ap-${id ?? "all"}`)
        .h(26)
        .px(10)
        .gap(6)
        .items_center()
        .rounded(13)
        .text_size(12.5)
        .border(1)
        .border_color(chosen === id ? t.accent : t.border)
        .bg(chosen === id ? t.selected : t.chrome)
        .text_color(chosen === id ? t.foreground : t.muted)
        .cursor_pointer()
        .hover((s) => s.text_color(t.foreground))
        .on_click((_e, cx) => {
          setShared(KEY_PROJECT, id);
          cx.notify();
        })
        .child(label)
        .child(div().text_color(t.muted).child(String(n)));
    // Agents want a decision in seconds, tickets a read: side by side on a wide page, each by urgency.
    // The column count follows the width only, so answering the last card of a column moves nothing.
    const zoom = Number(settings?.()?.zoom) > 0 ? Number(settings().zoom) : 1;
    const two = !detail && this.width / zoom >= TWO_COLUMNS_AT;
    const column = (
      /** @type {string} */ title,
      /** @type {Element[]} */ cards,
      /** @type {string} */ empty,
    ) =>
      v_flex()
        .flex_1()
        .min_w(0)
        .gap(8)
        .child(
          h_flex()
            .pt(6)
            .gap(8)
            .items_center()
            .child(
              div().text_size(11.5).font_semibold().text_color(t.muted).child(title.toUpperCase()),
            )
            .child(div().text_size(11.5).text_color(t.muted).child(String(cards.length))),
        )
        .children(cards)
        .when(!cards.length, (el) =>
          el.child(div().py(8).text_size(12.5).text_color(t.muted).child(empty)),
        );
    const agentCards = asks.map((a) => this.agentCard(a, t, now, known));
    const ticketCards = waiting.map((r) => this.ticketCard(r, t, now, cx));

    const top = detail
      ? div().pt(16).text_size(13).text_color(t.muted).child(`${count} waiting in ${where}`)
      : v_flex()
          .gap(14)
          .pt(20)
          .child(
            v_flex()
              .gap(4)
              .child(div().text_size(26).font_semibold().text_color(t.foreground).child("Asks"))
              .child(
                div()
                  .text_size(13.5)
                  .text_color(t.muted)
                  .child(`${count} waiting · ${today} answered today`),
              ),
          )
          .when(by.size > 1, (el) =>
            el.child(
              h_flex()
                .flex_wrap()
                .gap(6)
                .items_center()
                .child(chip(null, "All projects", allAsks.length + allWaiting.length))
                .children(
                  [...by.values()]
                    .filter((p) => p.id)
                    .sort((a, b) => a.name.localeCompare(b.name))
                    .map((p) => chip(p.id, p.name, p.n)),
                ),
            ),
          );
    const body = v_flex()
      .w_full()
      .max_w(two ? 1160 : 760)
      .gap(18)
      .pb(48)
      .child(top)
      .when(!bakers, (el) =>
        el.child(div().text_size(12.5).text_color(t.muted).child("Waiting for bakers data")),
      )
      .when(Boolean(bakers?.error), (el) =>
        el.child(
          div()
            .text_size(12.5)
            .text_color(t.blocked)
            .child(`bakers: ${/** @type {TicketData} */ (bakers).error}`),
        ),
      )
      .when(count > 0 && two, (el) =>
        el.child(
          h_flex()
            .w_full()
            .gap(24)
            .items_start()
            .child(column("Agents waiting", agentCards, "No agent waits for you."))
            .child(column("Tickets waiting", ticketCards, "No ticket waits for you.")),
        ),
      )
      .when(count > 0 && !two && asks.length > 0, (el) =>
        el.child(column("Agents waiting", agentCards, "")),
      )
      .when(count > 0 && !two && waiting.length > 0, (el) =>
        el.child(column("Tickets waiting", ticketCards, "")),
      )
      .when(count === 0, (el) =>
        el.child(
          div()
            .pt(24)
            .text_size(13)
            .text_color(t.muted)
            .child(
              where
                ? `Nothing in ${where} waits for you.`
                : "Nothing waits for you. Agents and tickets show up here when they need an answer.",
            ),
        ),
      );
    return v_flex()
      .id("bakers-ask")
      .size_full()
      .min_h(0)
      .bg(t.background)
      .text_color(t.foreground)
      .text_size(13)
      .on_size_change((size, cx) => {
        if (Math.abs((size?.width ?? 0) - this.width) >= 1) {
          this.width = size.width;
          cx.notify();
        }
      })
      .child(
        v_flex()
          .id("bakers-ask-list")
          .size_full()
          .overflow_y_scrollbar()
          .child(h_flex().w_full().px(24).justify_center().child(body)),
      );
  }
}
