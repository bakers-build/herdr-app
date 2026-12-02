// chat/view/cards: the chat's approval and question cards.
// What an agent waits for: an approval ("Do you want to run …?") or a question, as a card with
// buttons. Read with the sidecar's `card`; answered with `approve` and `answer` (docs/protocol.md).
// Keys go out only on a button press or a key, never on a timer: that includes "Show all", which
// walks the picker's tabs (`card --all`).
import { div } from "gpui-kit";
import { v_flex, h_flex, Textarea, TextareaState } from "gpui-base";
import { shared, setShared, agents, hc, run as herdrRun } from "herdr";
import { openTerminal, KEY_TERM } from "../state.js";
import { shownScreen, activeTab, KEY_WIN_H, KEY_WIN_W } from "../../shell/state.js";
import * as repository from "../repository.js";
import * as commands from "../commands.js";
import * as model from "../model.js";
import { read, keys, sendText, isCli } from "../../core/terminal.js";
import { parseScreen } from "../../ask/model.js";

export const CARD_MS = 1500;
// Herdr sizes a terminal only while a shown block lays it out: behind the chat, the run's terminal keeps a stale
// size (bakers' 80x24 start, or whatever sized it last). Narrower than Claude's widest key line (60 columns) the
// helper's exact check refuses every key; shorter than the picker, the question is "not on screen". So while a card
// waits, its poll shows the run's terminal for a moment (the flip), never the click: a click waiting on the flip
// raced the card's own polls.
const MIN_COLS = 80,
  MIN_ROWS = 30;
// Per terminal, the size a read after the last flip confirmed, and the pane it was in: a pane under 80x30 gives
// the same size again, and must not flash the terminal on every poll - until the pane changes.
/** @type {Map<string, { size: { cols: number, rows: number }, pane: string }>} */
const widened = new Map();
/** The terminals a flip runs for now. @type {Set<string>} */
const flipping = new Set();
// Per terminal, a count each refused answer bumps: a flip in flight then remembers no size (it saw the old screen).
/** @type {Map<string, number>} */
const refusals = new Map();
/** @param {string} address */
const forget = (address) => {
  widened.delete(address);
  refusals.set(address, (refusals.get(address) ?? 0) + 1);
};
// Per terminal, the tab whose chat a failed restore left hidden: the next poll selects the chat again.
/** @type {Map<string, string>} */
const unrestored = new Map();
// A key in the chat this recently holds a flip: the shown terminal may take the next key, and Enter approves.
const TYPED_MS = 2000;
/** @param {string} what @param {string} address @param {unknown} err */
const trace = (what, address, err) =>
  // biome-ignore lint/suspicious/noConsole: a flip that fails live looks like the bug itself; a live check reads this
  console.log(`[bakery-flip] ${what} ${address}: ${err}`);
// The chat's pane, which the tab's terminal takes when shown: the top bar notes its width, the chat its height.
const pane = () => `${shared(KEY_WIN_W)}x${shared(KEY_WIN_H)}`;
/** @param {{ cols: number, rows: number } | null | undefined} a @param {{ cols: number, rows: number } | null | undefined} b */
const sameSize = (a, b) => a?.cols === b?.cols && a?.rows === b?.rows;
// Shows the tab's terminal for a moment when the chat shows its card and the terminal is too small. Touches no card
// state: a click meanwhile goes out as always. Errors reject, for the caller to trace. `ready`: the card that
// started the flip still waits, and no key went to the chat in the last TYPED_MS.
/** @param {import("gpui-kit").Context} cx @param {string} address @param {() => boolean} ready */
async function widen(cx, address, ready) {
  // The tab the card shows on: `tab` shows it, so it must hold the card's terminal.
  const tab = activeTab()?.id;
  // The view the flip took over: only then the chat comes back (an agent briefly gone from agents() is no reason).
  const ours = () => !!tab && shownScreen() === "chat" && activeTab()?.id === tab;
  const owns = () => ours() && agents().find((a) => a.address === address)?.tab === tab;
  if (isCli(address) || flipping.has(address) || !ready() || !owns()) return;
  flipping.add(address);
  const gen = refusals.get(address);
  /** @returns {Promise<{ cols: number, rows: number } | null>} null when hc fails or gives no size */
  const size = async () => {
    try {
      const { cols, rows } = JSON.parse((await hc(["get", address, "--json"])).stdout);
      return cols > 0 && rows > 0 ? { cols, rows } : null;
    } catch {
      return null;
    }
  };
  /** @param {number} ms */
  const sleep = (ms) => new Promise((res) => cx.timer.after(ms, () => res(undefined)));
  let over = false,
    shown = false;
  // The size a read after the select gave, with the pane that read started in: only that one is kept.
  let seen = /** @type {{ size: { cols: number, rows: number }, pane: string } | null} */ (null);
  const body = async () => {
    const was = await size();
    const fine = !was || (was.cols >= MIN_COLS && was.rows >= MIN_ROWS);
    const known = widened.get(address);
    if (
      fine ||
      (known?.pane === pane() && sameSize(known.size, was)) ||
      over ||
      !ready() ||
      !owns()
    )
      return;
    shown = true;
    // Not showScreen: the stored screen stays "chat". Herdr gives the terminal the pane's size, and it keeps it.
    herdrRun("layout.select", { stack: "screen", child: "tab" });
    while (!over && ours()) {
      const at = pane();
      const now = await size();
      // A pane that changed during the read: its size belongs to neither pane.
      if (now && !over && pane() === at) seen = { size: now, pane: at };
      if (now && !sameSize(now, was)) return;
      await sleep(50);
    }
  };
  try {
    // One bound for the whole flip, the size reads included.
    await Promise.race([body().catch((err) => trace("flip", address, err)), sleep(1000)]);
  } finally {
    over = true;
    flipping.delete(address);
    // A confirmed size is remembered even when the user went elsewhere meanwhile, but not past a refused answer.
    if (seen && refusals.get(address) === gen) widened.set(address, seen);
    // Only while the view is still the flip's: a ticket, the Terminal view or another tab opened meanwhile stays.
    if (shown && tab && ours()) restore(address, tab);
  }
}
// Selects the chat again; when that throws, a later poll tries again (`retry`).
/** @param {string} address @param {string} tab */
function restore(address, tab) {
  try {
    herdrRun("layout.select", { stack: "screen", child: "chat" });
    unrestored.delete(address);
  } catch (err) {
    unrestored.set(address, tab);
    trace("restore", address, err);
  }
}
// A failed restore, once more: only while the stored screen is still the chat on the flip's tab.
/** @param {string} address */
function retry(address) {
  const tab = unrestored.get(address);
  if (!tab || flipping.has(address)) return;
  if (shownScreen() === "chat" && activeTab()?.id === tab) restore(address, tab);
  else unrestored.delete(address);
}
// What herdr-core types key by key into a picker (hc keys::typeable): an own answer with any other character
// (ä, ß, ?, !, :) it refuses, "characters Herdr cannot type yet".
const TYPEABLE = /^[A-Za-z0-9 ',.;/\-=[\]\\`]*$/;
/** @param {unknown} text */
export const typeable = (text) => TYPEABLE.test(String(text ?? ""));
/** @param {unknown} text */
const flat = (text) =>
  String(text ?? "")
    .replace(/[│\s]+/g, " ")
    .trim();

/**
 * An own answer to Claude's one-question picker that herdr-core cannot type: done as a person does it in the
 * terminal (Claude Code 2.1.296, as flockbook-modfeed's claude_steps): the number of "Type something.", then the
 * text pasted and Enter, as the reply box sends text (`hc send --force`). Only while the screen still shows this
 * question with that row. Answers in the shape `commands.answer` gives `act`.
 * @param {string} address @param {Record<string, any>} question @param {string} text @param {(ms: number) => Promise<void>} sleep
 * @returns {Promise<import("../../core/helper.js").Answer>}
 */
export async function pasteAnswer(address, question, text, sleep) {
  /** @param {string} result @param {string} [message] @returns {import("../../core/helper.js").Answer} */
  const done = (result, message) => ({
    header: null,
    end: null,
    error: null,
    lines: [{ type: "done", result, ...(message ? { message } : {}) }],
  });
  /** @param {string} message @returns {import("../../core/helper.js").Answer} */
  const failed = (message) => ({
    header: null,
    end: null,
    error: { code: "paste", message },
    lines: [],
  });
  const screen = await read(address);
  const head = flat(question.questions?.[0]?.text).slice(0, 40);
  const row = parseScreen(screen).options.find((o) => /^Type something\.?$/i.test(flat(o.label)));
  if (!row || !head || !flat(screen).includes(head))
    return done("changed", "The question is not on screen any more. Answer in the terminal.");
  const k = await keys(address, String(row.n));
  if (k.code !== 0)
    return failed(String(k.stderr ?? "").trim() || "Could not choose Type something.");
  await sleep(300);
  const r = await sendText(address, text);
  if (r.code !== 0) return failed(String(r.stderr ?? "").trim() || "Could not paste the answer.");
  return done("sent");
}

const KEY_FULL = "bakery.card.full"; // { address, card }: that full card

/** What the sidecar's `card` line holds (docs/protocol.md): a JSON line, so its fields are read as they come.
 *  @typedef {Record<string, any>} Card */
/** One agent's card state.
 *  @typedef {{ card: Card | null, at: number, busy: boolean, sending: boolean, note: string | null,
 *    picks: Map<number, Set<number>>, others: Map<number, string>, step?: number, read?: boolean }} CardEntry */

// Whether to read the card: herdr-app shows the agent as blocked, or the log ends with a call that
// waits (a pending perm or question row).
/** @param {{ status?: string } | null | undefined} agent @param {Record<string, any>[] | null | undefined} rows */
export function wanted(agent, rows) {
  if (!agent) return false;
  if (agent.status === "blocked") return true;
  const last = (rows || []).filter((r) => r.k === "perm" || r.k === "question").at(-1);
  return Boolean(last && (last.perm?.state === "pending" || last.question?.state === "pending"));
}

// Claude single-choice: non-empty own answer overrides any option pick (matches claude_steps).
/** @param {Record<string, any> | undefined} q @param {Map<number, Set<number>>} picks @param {Map<number, string>} others
 *  @param {number} i @param {boolean} otherWins */
const answerItem = (q, picks, others, i, otherWins) => {
  const other = (others.get(i) ?? "").trim();
  const p = otherWins && !q?.multi && other ? [] : [...(picks.get(i) ?? [])].sort((a, b) => a - b);
  return other ? { picks: p, other } : { picks: p };
};

// The answers `answer --answers` takes, from the picks and "other" texts. Null while one is empty.
/** @param {Record<string, any> | null | undefined} question @param {Map<number, Set<number>>} picks @param {Map<number, string>} others */
export function answersFor(question, picks, others) {
  /** @type {Record<string, any>[]} */
  const qs = question?.questions ?? [];
  const otherWins = question?.agent === "claude";
  /** @type {{ picks: number[], other?: string }[]} */
  const out = [];
  for (let i = 0; i < qs.length; i++) {
    const item = answerItem(qs[i], picks, others, i, otherWins);
    if (!item.picks.length && !item.other) return null;
    out.push(item);
  }
  return out.length ? out : null;
}

// The answers so far, for `card --answers` (the sidecar checks the own answers against the review rule). Null
// while no own answer is typed: then the card's labels alone decide.
/** @param {Record<string, any> | null | undefined} question @param {Map<number, Set<number>>} picks @param {Map<number, string>} others */
export function draftFor(question, picks, others) {
  /** @type {Record<string, any>[]} */
  const qs = question?.questions ?? [];
  const otherWins = question?.agent === "claude";
  if (!qs.some((_q, i) => (picks.get(i)?.size ?? 0) > 0 || (others.get(i) ?? "").trim()))
    return null;
  return qs.map((q, i) => answerItem(q, picks, others, i, otherWins));
}

export const MAX_QUESTIONS = 4;

// Whether question `qi` has a pick or an own answer.
/** @param {CardEntry} en @param {number} qi */
const answered = (en, qi) => Boolean(en.picks.get(qi)?.size || (en.others.get(qi) ?? "").trim());

// A digit key's number (1-9), or null.
/** @param {any} e */
export function digit(e) {
  const m = e?.modifiers ?? {};
  if (m.platform || m.cmd || m.control || m.alt) return null;
  return /^[1-9]$/.test(e?.key ?? "") ? Number(e.key) : null;
}

export class Cards {
  /** The agent the chat shows now; the chat sets it. @type {string | null | undefined} */
  shown;

  // The "other answer" boxes are made here, once: a view may not make input state while it draws.
  // `cx`: for the card's own focus, so 1-9 and Enter reach it and not the reply box.
  /** @param {import("gpui-kit").Context | null | undefined} cx */
  constructor(cx) {
    this.focus = cx?.focus_handle?.() ?? null;
    this.canFocus = () => true; // the chat says no while you type a reply
    this.keyAt = 0; // when the chat last took a key: a flip waits TYPED_MS after it
    /** @type {Map<string | null | undefined, CardEntry>} */
    this.byAgent = new Map();
    /** @type {string | null} */
    this.address = null; // whose card the boxes belong to now
    this.others = Array.from({ length: MAX_QUESTIONS }, (_v, qi) => {
      const input = TextareaState.new({ placeholder: "Or type your own answer", rows: 1 });
      input.on("change", (_e, cx) => {
        const e = this.byAgent.get(this.address);
        if (!e) return;
        const was = Boolean((e.others.get(qi) ?? "").trim());
        e.others.set(qi, input.value());
        // The card's `blocked` may change with it: the next poll reads it again at once.
        if (e.card?.kind === "question") e.at = 0;
        if (was !== Boolean(input.value().trim())) cx.notify();
      });
      return input;
    });
  }

  /** @param {string} address */
  entry(address) {
    let e = this.byAgent.get(address);
    if (!e) {
      e = {
        card: null,
        at: 0,
        busy: false,
        sending: false,
        note: null,
        picks: new Map(),
        others: new Map(),
      };
      this.byAgent.set(address, e);
    }
    return e;
  }

  /** @param {string | null | undefined} address */
  card(address) {
    return this.byAgent.get(address)?.card ?? null;
  }

  // What the card asks, as a short key: a new request gets a new key (and fades in again).
  /** @param {string} address */
  key(address) {
    const c = this.card(address);
    return c ? `${c.kind}:${c.command ?? c.title ?? c.questions?.[0]?.question ?? ""}` : "";
  }

  // Reads the card when `want`, at most every CARD_MS unless `force`. Drops it when not wanted.
  /** @param {import("gpui-kit").Context} cx @param {string | null | undefined} address @param {boolean} want @param {boolean} [force] */
  async poll(cx, address, want, force = false) {
    if (!address) return;
    retry(address);
    const e = this.entry(address);
    if (!want) {
      if (e.card || e.note) {
        e.card = null;
        e.note = null;
        cx.notify();
      }
      return;
    }
    if (e.busy || e.sending || (!force && Date.now() - e.at < CARD_MS)) return;
    e.busy = true;
    e.at = Date.now();
    try {
      const full = /** @type {{ address: string, card: Card } | null | undefined} */ (
        shared(KEY_FULL)
      );
      const fromFull =
        full?.address === address &&
        full.card?.kind === "question" &&
        !full.card.unread &&
        (!e.card || e.card.request === full.card.request)
          ? full.card
          : null;
      const kept =
        e.card?.kind === "question" &&
        !e.card.unread &&
        (fromFull || e.card.request?.startsWith("screen-"))
          ? e.card
          : fromFull;
      const qSrc = kept ?? (e.card?.kind === "question" ? e.card : null);
      const r = await repository.card(
        address,
        false,
        qSrc ? draftFor(qSrc.question, e.picks, e.others) : null,
        kept?.question ?? null,
      );
      const line = r.error ? null : r.lines.find((l) => l.type === "card");
      let card = line?.kind ? line : null;
      // The screen shows one question at a time; keep the full set read with "Show all".
      if (card && kept && card.request === kept.request && card.unread > 0) card = kept;
      // Keep the shared full card updated too so another view sees the latest `blocked`.
      if (card && !card.unread && full?.address === address && full.card?.request === card.request)
        setShared(KEY_FULL, { address, card });
      const fresh = card && card.request !== e.card?.request;
      // The card went (answered, or the chat moved on) while it held the keyboard: give it back, or every
      // Herdr shortcut stays dead (seen 2026-11-30). A fresh handle takes the next card's keys.
      if (!card && e.card && this.focus?.is_focused?.()) {
        this.focus.release?.();
        this.focus = cx?.focus_handle?.() ?? null;
      }
      if (JSON.stringify(card) !== JSON.stringify(e.card)) {
        if (card?.request !== e.card?.request) {
          e.picks = new Map();
          e.others = new Map();
          e.note = null;
          e.step = 0;
          if (this.address === address)
            this.others.forEach((i) => {
              i.set_value("");
            });
        }
        e.card = card;
        cx.notify();
      }
      // A new card takes the keyboard (1-9, Enter), unless you are typing a reply.
      if (fresh && address === this.shown && this.focus && this.canFocus()) this.focus.focus();
      if (!e.read) {
        e.read = true;
        cx.notify();
      }
      // Not awaited: the poll and a click never wait on the flip.
      const req = e.card?.request;
      if (e.card)
        widen(
          cx,
          address,
          () => e.card?.request === req && Date.now() - this.keyAt >= TYPED_MS,
        ).catch((err) => trace("flip", address, err));
    } finally {
      e.busy = false;
    }
  }

  // "Show all N questions": walks the picker's tabs (keys go out, on this click only) and keeps the
  // full card, shared so the other views show it too.
  /** @param {import("gpui-kit").Context} cx @param {string} address */
  async loadAll(cx, address) {
    const e = this.entry(address);
    if (e.sending || !e.card?.unread) return;
    e.sending = true;
    e.note = null;
    cx.notify();
    try {
      const r = await repository.card(address, true);
      const line = r.error ? null : r.lines.find((l) => l.type === "card");
      if (line?.kind === "question" && line.request === e.card.request && !line.unread) {
        e.card = line;
        setShared(KEY_FULL, { address, card: line });
      } else
        e.note =
          r.error?.message ||
          "Could not read the other questions. Answer them in the agent's terminal.";
    } finally {
      e.sending = false;
      cx.notify();
    }
  }

  // 1-9 picks an option of the first question without a pick (a multi-choice one: toggles);
  // on an approval 1 allows once and 2 denies. Enter sends the answer. True when it took the key.
  /** @param {any} e @param {import("gpui-kit").Context} cx @param {string} address */
  key_down(e, cx, address) {
    const en = this.byAgent.get(address),
      c = en?.card;
    if (!c || en.sending) return false;
    const n = digit(e);
    if (c.kind === "approval") {
      // Answered already (the sidecar keeps one answer per prompt): the keys stay with whoever has the focus.
      if (c.answered) return false;
      if (n === 1 || n === 2) {
        cx.spawn((cx) => this.approve(cx, address, n === 1));
        return true;
      }
      return false;
    }
    /** @type {Record<string, any>[]} */
    const qs = c.question?.questions ?? [];
    if (e?.key === "enter") {
      if (c.unread > 0) return false;
      const step = en.step ?? 0;
      if (step < qs.length - 1) {
        if (!answered(en, step)) return false;
        en.step = step + 1;
        cx.notify();
        return true;
      }
      if (!c.blocked && answersFor(c.question, en.picks, en.others)) {
        cx.spawn((cx) => this.answer(cx, address));
        return true;
      }
      return false;
    }
    if (n === null) return false;
    const qi = Math.min(en.step ?? 0, qs.length - 1);
    // The number after the options moves the keyboard into the own-answer box.
    if (n - 1 === (qs[qi]?.options ?? []).length && this.others[qi]) {
      this.others[qi].focus?.();
      return true;
    }
    if (!this.pick(en, qs, qi, n - 1)) return false;
    cx.notify();
    return true;
  }

  // Picks option `oi` of question `qi`. A one-choice pick moves on to the next question.
  /** @param {CardEntry} en @param {Record<string, any>[]} qs @param {number} qi @param {number} oi */
  pick(en, qs, qi, oi) {
    const q = qs[qi];
    if (!q || oi >= (q.options ?? []).length) return false;
    const s = new Set(q.multi ? (en.picks.get(qi) ?? []) : []);
    if (s.has(oi)) s.delete(oi);
    else s.add(oi);
    en.picks.set(qi, s);
    // The card's `blocked` may change with picks: the next poll reads it again at once.
    if (en.card?.kind === "question") en.at = 0;
    if (!q.multi && s.size && qi < qs.length - 1) en.step = qi + 1;
    return true;
  }

  /** @param {import("gpui-kit").Context} cx @param {string} address @param {(card: Card) => Promise<import("../../core/helper.js").Answer>} run */
  async act(cx, address, run) {
    const e = this.entry(address);
    if (e.sending || !e.card) return;
    e.sending = true;
    e.note = null;
    cx.notify();
    /** @type {string | null} */
    let note = null,
      changedNoMsg = false;
    try {
      const r = await run(e.card);
      const done = r.lines.find((l) => l.type === "done");
      // A refused answer: the kept size may be stale, so the next poll flips again.
      if (done?.result === "screen_changed" || done?.result === "changed") forget(address);
      if (r.error) note = r.error.message;
      else if (done?.result === "sent") e.card = null;
      else if (model.agentChanged(done))
        note = model.keysMayBeIn(done) ? /** @type {any} */ (done).message : model.AGENT_CHANGED;
      else if (done?.result === "changed") {
        changedNoMsg = !done?.message;
        note = done?.message || "It changed on screen. Here is what it shows now.";
      } else note = done?.message || "The keys did not go out.";
    } finally {
      e.sending = false;
    }
    await this.poll(cx, address, true, true);
    if (changedNoMsg && !e.card) note = "The screen changed. Answer in the terminal.";
    e.note = note; // after the read: a new card would clear it
    cx.notify();
  }

  /** @param {import("gpui-kit").Context} cx @param {string} address @param {boolean} allow */
  approve(cx, address, allow) {
    return this.act(cx, address, (c) => commands.approve(address, c.request, allow));
  }

  // A reply typed in the chat's own box while a question waits: that question's own answer, as if typed in the
  // card. True when sent that way; a note when a question waits but the reply cannot be its answer; false: none.
  /** @param {import("gpui-kit").Context} cx @param {string | null | undefined} address @param {string} text
   *  @returns {boolean | string} */
  answerWith(cx, address, text) {
    const e = this.byAgent.get(address),
      c = e?.card;
    if (!address || !e || !c || c.kind !== "question" || e.sending) return false;
    /** @type {unknown[]} */
    const qs = c.question?.questions ?? [];
    if (qs.length !== 1 || c.blocked || c.unread > 0)
      return "The agent waits for its questions in the card above: answer them there.";
    e.picks.set(0, new Set());
    e.others.set(0, text);
    if (this.address === address) this.others[0]?.set_value(text);
    cx.spawn((cx) => this.answer(cx, address));
    return true;
  }

  /** @param {import("gpui-kit").Context} cx @param {string} address */
  answer(cx, address) {
    const e = this.entry(address);
    const answers = answersFor(e.card?.question, e.picks, e.others);
    if (!answers) return;
    // An own answer herdr-core cannot type, to Claude's one-question picker: pasted (pasteAnswer).
    const q = e.card?.question,
      own = answers[0]?.other;
    if (
      q?.delivery === "picker" &&
      q.agent === "claude" &&
      q.questions?.length === 1 &&
      !q.questions[0].multi &&
      own &&
      !typeable(own)
    ) {
      const sleep = (/** @type {number} */ ms) =>
        new Promise((res) => cx.timer.after(ms, () => res(undefined)));
      return this.act(cx, address, () => pasteAnswer(address, q, own, sleep));
    }
    return this.act(cx, address, (c) => commands.answer(address, c.request, answers));
  }

  // The card for `address`, or null. `id` makes the ids unique when two views show one.
  /** @param {string} address @param {import("../../ui/theme.js").Theme} t @param {string} [id] */
  view(address, t, id = "card") {
    const e = this.byAgent.get(address);
    const c = e?.card;
    if (!c && !e?.note) return null;
    /** @param {string} bid @param {string} label @param {boolean} primary @param {(cx: import("gpui-kit").Context) => unknown} action @param {boolean} [off] */
    const button = (bid, label, primary, action, off = false) =>
      div()
        .id(`${id}-${bid}`)
        .h(30)
        .px(14)
        .flex()
        .items_center()
        .rounded(8)
        .text_size(13)
        .bg(off ? t.chrome : primary ? t.accent : t.chrome)
        .text_color(
          off
            ? t.dim
            : primary
              ? String(t.background).length > 7
                ? "#0b0f14"
                : t.background
              : t.foreground,
        )
        .border(1)
        .border_color(primary && !off ? t.accent : t.border)
        .when(!off, (el) =>
          el.hover((s) => s.opacity(0.9)).on_click((_e, cx) => cx.spawn((cx) => action(cx))),
        )
        .child(label);
    const box = v_flex().id(id).w_full().max_w(800).p(14).gap(10).rounded(14).bg(t.raised);
    if (this.focus)
      box
        .track_focus(this.focus)
        .on_mouse_down("left", () =>
          /** @type {import("gpui-kit").FocusHandle} */ (this.focus).focus(),
        )
        .on_key_down((ev, cx) => {
          // Only while the card holds the keyboard: keys typed in the own-answer box bubble up here too.
          if (this.focus?.is_focused?.() === false) return;
          if (this.key_down(ev, cx, address)) cx.stop_propagation();
        });
    /** @param {number} n */
    const hint = (n) =>
      div()
        .size(18)
        .flex_none()
        .rounded(5)
        .border(1)
        .border_color(t.border)
        .flex()
        .items_center()
        .justify_center()
        .text_size(10.5)
        .text_color(t.muted)
        .child(String(n));
    /** @param {string} text */
    const head = (text) =>
      h_flex()
        .gap(8)
        .items_center()
        .child(div().size(8).flex_none().rounded(4).bg(t.blocked))
        .child(div().text_size(13.5).font_semibold().text_color(t.foreground).child(text));
    // The terminal window for this agent (one at a time: an open one closes first).
    const toTerminal = async () => {
      const a = /** @type {import("../../shell/state.js").TermTarget} */ (
        (agents() ?? []).find((x) => x.address === address) ?? { address }
      );
      if (shared(KEY_TERM)) openTerminal(null);
      openTerminal(a);
    };
    const tail = () =>
      e.note ? div().id(`${id}-note`).text_size(12).text_color(t.blocked).child(e.note) : null;

    if (!c) {
      return box
        .child(head("The agent waits in the terminal"))
        .child(/** @type {import("gpui-kit").NativeElement} */ (tail()))
        .child(
          h_flex()
            .gap(10)
            .items_center()
            .child(div().flex_1())
            .child(button("terminal", "Answer in terminal", false, toTerminal)),
        );
    }

    if (c.kind === "approval") {
      box.child(head(c.title || (c.tool ? `${c.tool} wants to run` : "Approval needed")));
      if (c.command)
        box.child(
          div()
            .id(`${id}-command`)
            .max_h(140)
            .overflow_y_scrollbar()
            .px(10)
            .py(8)
            .rounded(8)
            .bg(t.background)
            .text_size(12.5)
            .font_family("Menlo")
            .text_color(t.foreground)
            .child(c.command),
        );
      // Answered and still drawn (the agent has not moved on, or hc still holds the key): no second answer.
      const off = e.sending || c.answered === true;
      box.child(
        h_flex()
          .gap(8)
          .items_center()
          .child(
            button(
              "allow",
              e.sending ? "Sending…" : "1  Allow once",
              true,
              (cx) => this.approve(cx, address, true),
              off,
            ),
          )
          .child(button("deny", "2  Deny", false, (cx) => this.approve(cx, address, false), off))
          .when(c.answered === true, (el) =>
            el.child(
              div().text_size(12).text_color(t.muted).child("Answer sent. Waiting for the agent."),
            ),
          ),
      );
      const n = tail();
      if (n) box.child(n);
      return box;
    }

    const q = c.question ?? { questions: [] };
    // One question at a time, as in Flockbook: "Question 1 of 2", Back and Next, Send on the last.
    const count = q.questions.length,
      step = Math.min(e.step ?? 0, Math.max(0, count - 1));
    box.child(
      h_flex()
        .gap(10)
        .items_center()
        .child(
          head(count > 1 ? `The agent asks · question ${step + 1} of ${count}` : "The agent asks"),
        )
        .when(count > 1, (el) =>
          el.child(div().flex_1()).child(
            h_flex()
              .gap(5)
              .children(
                q.questions.map((/** @type {unknown} */ _x, /** @type {number} */ i) =>
                  div()
                    .id(`${id}-dot-${i}`)
                    .size(7)
                    .rounded(4)
                    .bg(i === step ? t.accent : answered(e, i) ? t.muted : t.border)
                    .on_click((_ev, cx) => {
                      e.step = i;
                      cx.notify();
                    }),
                ),
              ),
          ),
        ),
    );
    q.questions.forEach((/** @type {Record<string, any>} */ qq, /** @type {number} */ qi) => {
      if (qi !== step) return;
      const picks = e.picks.get(qi) ?? new Set();
      const claude = q.agent === "claude";
      const own = Boolean((e.others.get(qi) ?? "").trim());
      const sec = v_flex().gap(6);
      if (qq.header) sec.child(div().text_size(11.5).text_color(t.muted).child(qq.header));
      sec.child(
        div()
          .text_size(13.5)
          .text_color(t.foreground)
          .child(qq.text || ""),
      );
      (qq.options ?? []).forEach(
        (/** @type {Record<string, any>} */ o, /** @type {number} */ oi) => {
          const on = picks.has(oi) && (Boolean(qq.multi) || !claude || !own);
          sec.child(
            h_flex()
              .id(`${id}-q${qi}-o${oi}`)
              .px(10)
              .py(7)
              .gap(10)
              .items_center()
              .rounded(8)
              .bg(on ? t.selected : t.background)
              .border(1)
              .border_color(on ? t.accent : t.border)
              .hover((s) => s.bg(on ? t.selected : t.hover))
              .on_click((_e, cx) => {
                this.pick(e, q.questions, qi, oi);
                cx.notify();
              })
              .child(
                div()
                  .size(14)
                  .flex_none()
                  .rounded(qq.multi ? 3 : 7)
                  .border(1)
                  .border_color(on ? t.accent : t.muted)
                  .bg(on ? t.accent : t.background),
              )
              .child(
                v_flex()
                  .flex_1()
                  .min_w(0)
                  .child(
                    h_flex()
                      .gap(6)
                      .child(
                        div()
                          .text_size(13)
                          .text_color(t.foreground)
                          .child(o.label || ""),
                      )
                      .when(Boolean(o.recommended), (el) =>
                        el.child(div().text_size(11).text_color(t.accent).child("Recommended")),
                      ),
                  )
                  .when(Boolean(o.detail), (el) =>
                    el.child(div().text_size(12).text_color(t.muted).child(o.detail)),
                  ),
              )
              .when(oi < 9, (el) => el.child(hint(oi + 1))),
          );
        },
      );
      // The boxes are shared by every card; fill them with this card's text when it is shown.
      const input = this.others[qi];
      if (this.address !== address) {
        this.others.forEach((b, k) => {
          b.set_value(e.others.get(k) ?? "");
        });
        this.address = address;
      }
      // Own answer: a row like the options. A press stays in the text box: the card would take the focus.
      // Keys are not stopped here: a stopped key counts as handled and never reaches the Textarea.
      /** @param {unknown} _ev @param {import("gpui-kit").Context} cx */
      const keep = (_ev, cx) => cx.stop_propagation();
      if (input)
        sec.child(
          h_flex()
            .id(`${id}-q${qi}-other`)
            .px(10)
            .py(7)
            .gap(10)
            .items_center()
            .rounded(8)
            .bg(own ? t.selected : t.background)
            .border(1)
            .border_color(own ? t.accent : t.border)
            .on_mouse_down("left", keep)
            .child(
              div()
                .size(14)
                .flex_none()
                .rounded(qq.multi ? 3 : 7)
                .border(1)
                .border_color(own ? t.accent : t.muted)
                .bg(own ? t.accent : t.background),
            )
            .child(div().flex_1().min_w(0).child(Textarea.new(input).w_full().text_size(13)))
            .when((qq.options ?? []).length < 9, (el) =>
              el.child(hint((qq.options ?? []).length + 1)),
            ),
        );
      box.child(sec);
    });
    // The terminal's review screen could not show these answers: `answer` would refuse, so Send is off from the start.
    if (c.blocked && !(c.unread > 0))
      box.child(
        h_flex()
          .id(`${id}-blocked`)
          .gap(10)
          .items_center()
          .child(div().flex_1().min_w(0).text_size(12).text_color(t.blocked).child(c.blocked))
          .child(button("terminal", "Answer in terminal", false, toTerminal)),
      );
    if (c.unread > 0) {
      const total = q.questions.length + c.unread;
      box.child(
        h_flex()
          .gap(10)
          .items_center()
          .child(
            button(
              "all",
              e.sending ? "Reading…" : `Show all ${total} questions`,
              true,
              (cx) => this.loadAll(cx, address),
              e.sending,
            ),
          )
          .child(
            div()
              .text_size(12.5)
              .text_color(t.muted)
              .child(
                `${c.unread} more question${c.unread === 1 ? " follows" : "s follow"}. Answer them all here, then send.`,
              ),
          ),
      );
    } else {
      const ready = !c.blocked && Boolean(answersFor(q, e.picks, e.others));
      const last = step >= count - 1;
      // The hint on the left; Back, then Next or Send answer at the right end.
      box.child(
        h_flex()
          .gap(10)
          .items_center()
          .child(
            div()
              .text_size(12)
              .text_color(t.dim)
              .child(count ? `1-9 picks · Enter ${last ? "sends" : "goes on"}` : ""),
          )
          .child(div().flex_1())
          .when(step > 0, (el) =>
            el.child(
              button("back", "Back", false, async (cx) => {
                e.step = step - 1;
                cx.notify();
              }),
            ),
          )
          .child(
            last
              ? button(
                  "answer",
                  e.sending ? "Sending…" : "Send answer",
                  true,
                  (cx) => this.answer(cx, address),
                  !ready || e.sending,
                )
              : button(
                  "next",
                  "Next",
                  true,
                  async (cx) => {
                    e.step = step + 1;
                    cx.notify();
                  },
                  !answered(e, step),
                ),
          ),
      );
    }
    const n = tail();
    if (n) box.child(n);
    return box;
  }
}
