// chat/view/chat: the shown agent's conversation, from the sidecar's `feed` (docs/protocol.md).
// The list is a virtual list with guessed heights (presenter/estimate.js): `list` measures rows itself, but it
// cannot be scrolled from code, and the chat must open at the newest message. Every row shows in full.
import { div, svg } from "gpui-kit";
import { v_flex, h_flex, Scrollbar, v_virtual_list, VirtualListScrollHandle } from "gpui-base";
import { run, shared, setShared, settings } from "herdr";
import {
  currentAgent,
  machineOf,
  shownScreen,
  watchEdge,
  noteWindowHeight,
  KEY_WIN_H,
  BAR_H,
  openMenu,
} from "../../shell/state.js";
import { KEY_DETAIL, openDetail } from "../../ticket/state.js";
import { flockIcon, tokens } from "../../ui/theme.js";
import { Appear, SPIN_MS, FADE } from "../../ui/motion.js";
import { now, record, flush, loadTiming } from "../../core/timing.js";
import * as repository from "../repository.js";
import { emptyFeed, applyFeed, applyOlder, olderFrom } from "../presenter/feed.js";
import { notify } from "herdr";
import { GUTTER } from "../../core/markdown/measure.js";
import { rowHeight } from "../presenter/estimate.js";
import {
  ROW_PAD_Y,
  BUBBLE_PAD_X,
  BUBBLE_PAD_Y,
  BUBBLE_GAP,
  IMAGES_FS,
  bubbleWidth,
  bubbleTextWidth,
  CHIP_H,
  CHIP_PAD_Y,
  CHIP_GAP,
  OPEN_INDENT,
  CALL_H,
  SEP_H,
  FOOTER_H,
  STATUS_H,
  CARD_ROW_H,
  OTHER_H,
} from "../presenter/metrics.js";
import { Composer } from "./composer.js";
import { markdownView, codeBlockAt } from "../../ui/markdown/view.js";
import { toggleVoice, isListening } from "../voice.js";
import { readChatRows } from "../repository.js";
import { bakery } from "../../ticket/store.js";
import { CliAsk } from "./cli-ask.js";
import { chatLog, textScale } from "../state.js";

/** @typedef {import("../model.js").LogTarget} LogTarget */
/** @typedef {import("../model.js").ChatRow} ChatRow */
/** @typedef {import("../model.js").Feed} Feed */
/** @typedef {import("../model.js").PendingJump} PendingJump */

const logTarget = () => {
  const l = chatLog();
  return l?.path ? l : null;
};
import { setting, chatOn } from "../../shell/store.js";

// Herdr's zoom: line heights round in zoomed px (core/markdown/measure.js lineHeight).
const appZoom = () => {
  const z = Number(settings?.()?.zoom);
  return z > 0 ? z : 1;
};
import { Cards, wanted } from "./cards.js";
import { HelperUI, isRemoteProblem } from "./helper-card.js";
import {
  pollGlance,
  glanceOn,
  glanceFor,
  glancedAt,
  seenFor,
  markSeen,
  summaryFor,
} from "../glance.js";
import { arrive, sinceLeft } from "../presenter/since.js";
import { sinceCard } from "./since.js";
import { KEY_JUMP, KEY_INPUT_H, term, readingLayout } from "../../resources/state.js";

export const POLL_MS = 2000;
const CHECK_MS = 400;
// Older rows load by themselves while all rows fit on screen (with FILL_PX to spare), at most AUTO_OLDER
// times a chat is opened: a log whose last 2 MB is only tool output can hold no rows for a long way back.
const AUTO_OLDER = 5,
  FILL_PX = 400;
const JUMP_WAIT_MS = 15000; // Show in chat: a click this recent is for a chat made after it; the chat waits this long for its log
const JUMP_PAGES = 32; // Show in chat reads back at most this many 2 MB pages (Resources reads 64 MB)

// A chat chip: a tool chip, a note from another agent, a running call. The caller adds what it shows.
/** @param {import("../../ui/theme.js").Theme} t */
function chip(t) {
  return h_flex()
    .h(CHIP_H)
    .px(10)
    .gap(6)
    .items_center()
    .rounded(14)
    .bg(t.chrome)
    .border(1)
    .border_color(t.border)
    .text_size(12.5)
    .text_color(t.muted);
}

// The chip's SF Symbols name, mapped to one of this mod's icons.
/** @param {unknown} symbol */
export function chipIcon(symbol) {
  const s = String(symbol || "");
  if (s.startsWith("terminal")) return flockIcon("terminal");
  if (s.startsWith("doc") || s.includes("pencil")) return flockIcon("doc");
  if (s.includes("magnifyingglass")) return flockIcon("search");
  return flockIcon("tool");
}

// ⌘⌥↑ / ⌘⌥↓ (any order of the modifiers): the previous or next space.
/** @param {any} e */
export function spaceKey(e) {
  const m = e?.modifiers ?? {};
  if (!(m.platform || m.cmd) || !m.alt || m.shift || m.control) return null;
  return e.key === "up" ? "space.prev" : e.key === "down" ? "space.next" : null;
}

// A tool's input or a label in one line: its first line with text, and " …" when more lines follow.
// A one-line row draws every line of a multi-line text (a heredoc) over the rows around it.
/** @param {unknown} text */
export function oneLine(text) {
  const lines = String(text ?? "")
    .split(/\r\n|\r|\n/)
    .map((l) => l.replace(/\t/g, " ").trim());
  const i = lines.findIndex(Boolean);
  if (i < 0) return "";
  return lines.slice(i + 1).some(Boolean) ? `${lines[i]} …` : lines[i];
}

// Who sent a note (a user row with `from`, hc's "t2 docs-worker"): its name, else its terminal.
/** @param {unknown} from */
export function noteSender(from) {
  const [id, ...name] = String(from ?? "")
    .trim()
    .split(/\s+/);
  return name.join(" ") || id || "agent";
}

// The chat input's height, for the Resources window's bottom.
/** @param {{ height?: number } | null | undefined} size */
function noteInputHeight(size) {
  const h = Math.round(size?.height ?? 0);
  if (h > 0 && shared(KEY_INPUT_H) !== h) setShared(KEY_INPUT_H, h);
}

export class ChatView {
  /** @param {unknown} _props @param {import("gpui-kit").Context} cx */
  init(_props, cx) {
    /** @type {VirtualListScrollHandle} */
    this.scroll = VirtualListScrollHandle.new();
    /** @type {Map<string, Feed>} */
    this.feeds = new Map(); // address → feed state (emptyFeed)
    /** @type {string | null} */
    this.address = null; // the agent shown
    /** @type {number} */
    this.width = 0; // the pane's width, from on_size_change
    /** @type {boolean} */
    this.follow = true; // keep the newest row on screen
    /** @type {Set<string>} */
    this.open = new Set(); // tool rows that show their calls
    /** @type {WeakMap<object, { w: number, open: boolean, k: number, zoom: number, h: number }>} */
    this.heights = new WeakMap(); // row → { w, open, k, zoom, h }
    /** @type {boolean} */
    this.busy = false;
    /** @type {number} */
    this.lastPoll = 0;
    /** @type {Composer} */
    this.composer = new Composer(cx);
    // A reply while a question waits answers the question (cards.js answerWith).
    this.composer.onReply = (text, cx) => this.cards.answerWith(cx, this.address, text);
    // Settings › Voice › Dictate when an agent needs you: the shown agent stops working and waits.
    /** @type {string | null} */
    this.voiceWas = null;
    cx.timer.every(700, () => {
      const a = currentAgent(),
        st = a?.status ?? null;
      const was = this.voiceWas;
      this.voiceWas = st;
      if (
        chatOn() &&
        setting("voice_auto") === "on" &&
        was === "working" &&
        (st === "blocked" || st === "done" || st === "idle") &&
        !isListening()
      )
        void toggleVoice(() => this.composer.box?.(a)?.input?.focus());
    });
    this.composer.seen = (address) => {
      const f = this.feeds.get(address);
      return f ? { agent: f.agent ?? null, path: f.path ?? null } : null;
    };
    /** @type {Appear} */
    this.appear = new Appear();
    /** @type {Cards} */
    this.cards = new Cards(cx);
    /** @type {CliAsk} */
    this.cliAsk = new CliAsk(cx); // a herdr CLI run that asks: answered here, under its log
    /** @type {HelperUI} */
    this.helper = new HelperUI();
    /** @type {(cx: import("gpui-kit").Context) => Promise<void>} */
    this.refresh = (cx) => {
      this.lastPoll = 0;
      return chatOn() ? this.poll(cx) : Promise.resolve();
    };
    this.composer.onNewConversation = (_address, cx) => this.refresh(cx);
    this.cards.canFocus = () => this.composer?.empty !== false;
    this.switchTo(currentAgent()?.address ?? null);
    // A jump from before this copy started is done, unless it is recent: Show in chat from another screen makes the chat after the click.
    const j = /** @type {{ at?: number, terminal?: string, row?: string } | undefined} */ (
      shared(KEY_JUMP)
    );
    /** @type {number | null} */
    this.jumped = j?.at && Date.now() - j.at < JUMP_WAIT_MS ? null : (j?.at ?? null);
    // The chat view is an experiment (Bakery settings, Experimental): off, it reads nothing, no feed and no cards.
    if (chatOn()) cx.spawn((cx) => this.poll(cx));
    cx.timer.every(CHECK_MS, (cx) => this.tick(cx));
    cx.spawn(async () => {
      if (await loadTiming()) cx.timer.every(1000, () => flush());
    });
  }

  /** @returns {Feed | null | undefined} */
  feed() {
    return this.address ? this.feeds.get(this.address) : null;
  }

  // Every chat opens at its newest message, also one read before.
  /** @param {string | null} address */
  switchTo(address) {
    this.address = address;
    this.cards.shown = address;
    if (address && !this.feeds.has(address)) this.feeds.set(address, emptyFeed(address));
    this.follow = true;
    this.open = new Set();
    /** @type {number} */
    this.autoOlder = 0;
    /** @type {PendingJump | null} */
    this.pendingJump = null;
    /** @type {number} */
    this.arriving = Date.now();
    this.away = null;
    this.toNewest();
  }

  // The chat is on screen with this agent's newest item: say so (glance.js). On the way in, first see how
  // long the chat was away: that is the "Since you left" card. `arriving`: when the chat came on screen (ms).
  // A glance line from before then can be old (nothing polls while the chat is not on screen), so the chat
  // waits for a newer one, and marks nothing until then.
  /** @param {import("gpui-kit").Context} cx */
  see(cx) {
    const a = this.address,
      g = a && glanceOn() ? glanceFor(a) : null;
    if (!g?.id) return;
    if (this.arriving) {
      if (/** @type {number} */ (glancedAt()) < this.arriving) return;
      this.arriving = 0;
      this.away = arrive(/** @type {string} */ (a), seenFor(a), g, Date.now());
      if (this.away) cx.notify();
    }
    cx.spawn(() => markSeen(/** @type {string} */ (a)));
  }

  // The owner's message the card names: bring it to the top of the list.
  /** @param {string} id @param {import("gpui-kit").Context} cx */
  jumpTo(id, cx) {
    const i = this.feed()?.rows.findIndex((r) => r.id === id) ?? -1;
    if (i < 0) return;
    this.follow = false;
    this.scroll.scroll_to_item(i, "top");
    cx.notify();
  }

  /** @param {import("gpui-kit").Context} cx */
  tick(cx) {
    if (!chatOn()) {
      if (this.helper.changed()) cx.notify(); // the tab menu's Remove helper still asks here
      return;
    }
    const lt = logTarget();
    const a = lt ? `log:${lt.path}` : (currentAgent()?.address ?? null);
    if (a !== this.address) {
      this.switchTo(a);
      this.lastPoll = 0;
      cx.notify();
    }
    // Coming back to the chat screen (from Overview, Needs you, a shell tab) also opens at the end.
    const screen = shownScreen();
    if (screen === "chat" && this.screen !== "chat") {
      this.follow = true;
      this.arriving = Date.now();
      this.toNewest();
      cx.notify();
    }
    this.screen = screen;
    // "Show in chat" in the Resources window: once, for this agent, when its row is loaded (after the
    // way-in above, which opens at the newest).
    const j = /** @type {{ at?: number, terminal?: string, row?: string } | undefined} */ (
      shared(KEY_JUMP)
    );
    if (j?.at && j.at !== this.jumped) {
      this.jumped = j.at;
      if (term(j.terminal) === term(this.address))
        this.pendingJump = {
          row: /** @type {string} */ (j.row),
          pages: 0,
          path: null,
          since: Date.now(),
        };
    }
    this.showJump(cx);
    // On the way in, the glance is asked now, not after the usual wait.
    if (screen === "chat") {
      const force = Boolean(this.arriving) && this.forced !== this.arriving;
      if (force) this.forced = this.arriving;
      cx.spawn((cx) => pollGlance(cx, force));
      this.see(cx);
    }
    if (this.helper.changed()) cx.notify();
    cx.spawn((cx) => this.composer.pollStatus(cx));
    const agent = currentAgent();
    if (!String(this.address).startsWith("log:"))
      cx.spawn((cx) => this.cards.poll(cx, this.address, wanted(agent, this.feed()?.rows)));
    if (this.wantOlder) {
      this.wantOlder = false;
      cx.spawn((cx) => this.loadOlder(cx));
    }
    if (Date.now() - this.lastPoll >= POLL_MS) return this.poll(cx);
  }

  // Show in chat (Resources): the row when it is loaded. An older one: read back (--before, JUMP_PAGES at most) to
  // it, then show it. Waits for the chat's first read; another agent or log drops it. Not found: a hint, not nothing.
  /** @param {import("gpui-kit").Context} cx */
  showJump(cx) {
    const p = this.pendingJump,
      f = this.feed();
    if (!p || !f) return;
    // Not read yet (or only an error so far, or no log): wait, JUMP_WAIT_MS at most.
    if (!f.loaded || f.path === null) {
      if (Date.now() - p.since < JUMP_WAIT_MS) return;
      this.pendingJump = null;
      notify({
        title: "Could not show the message",
        body: "The chat could not read this agent's conversation.",
        level: "info",
        timeout: 4000,
      });
      return;
    }
    if (this.olderBusy) return;
    if (p.path === null) p.path = f.path;
    else if (p.path !== f.path) {
      this.pendingJump = null;
      return;
    }
    if (f.rows.some((r) => r.id === p.row)) {
      this.pendingJump = null;
      this.jumpTo(p.row, cx);
      return;
    }
    const back = olderFrom(f);
    if (back !== null && p.pages < JUMP_PAGES && !p.failed) {
      p.pages++;
      cx.spawn(async (cx) => {
        const n = f.rows.length;
        await this.loadOlder(cx);
        if (f.rows.length === n && olderFrom(f) === back) p.failed = true; // the read failed: nothing more came
        this.showJump(cx);
      });
      return;
    }
    this.pendingJump = null;
    notify(
      back === null
        ? {
            title: "Message not found",
            body: "Could not find this message in the chat's conversation.",
            level: "info",
            timeout: 4000,
          }
        : {
            title: "Message not loaded",
            body: "This message is older than what the chat has loaded. Scroll up to load older messages, then try again.",
            level: "info",
            timeout: 4000,
          },
    );
  }

  // The first row is on screen and the log goes back further: read the 2 MB before and put it on
  // top, keeping the same row where it was.
  /** @param {import("gpui-kit").Context} cx */
  async loadOlder(cx) {
    // Null only when `before` is null: the guard below returns first.
    const f = /** @type {Feed} */ (this.feed());
    const before = f ? olderFrom(f) : null;
    if (before === null || this.olderBusy) return;
    this.olderBusy = true;
    cx.notify();
    try {
      const t0 = now();
      const answer = await repository.older(f.address, before, /** @type {string} */ (f.path));
      record("feed.older", now() - t0);
      const added = applyOlder(f, answer, before);
      // Following the end: rows added on top keep the end in view. Reading: the same row stays where it was.
      if (added && f === this.feed()) {
        if (this.follow) this.toNewest();
        else this.scroll.scroll_to_item(added, "top");
      }
      // Only tool output in that range: go on back, within the same cap.
      const back = olderFrom(f);
      if (
        !added &&
        f === this.feed() &&
        back !== null &&
        back < before &&
        this.autoOlder < AUTO_OLDER
      ) {
        this.autoOlder++;
        this.wantOlder = true;
      }
    } finally {
      this.olderBusy = false;
      cx.notify();
    }
  }

  // One `feed` for the shown agent. Notifies only when rows or the error changed.
  /** @param {import("gpui-kit").Context} cx */
  async poll(cx) {
    const f = this.feed();
    if (!f || this.busy) return;
    if (String(f.address).startsWith("log:")) {
      // An ended run's log: read once; a live herdr CLI run's every few seconds.
      if (f.loaded && !(logTarget()?.live && Date.now() - (f.readAt ?? 0) > 4000)) return;
      f.readAt = Date.now();
      this.busy = true;
      try {
        const lt = logTarget();
        const rows = /** @type {ChatRow[]} */ (await readChatRows(f.address.slice(4), !lt?.live));
        // On the ticket detail page the head above names the ticket and run already.
        const headed =
          lt &&
          /** @type {{ identifier?: string } | undefined} */ (shared(KEY_DETAIL))?.identifier ===
            lt.identifier;
        f.tail = [
          ...(headed
            ? []
            : [
                {
                  type: "row",
                  id: "log-head",
                  k: "sep",
                  text: lt?.title ?? "This run has ended; its log",
                },
              ]),
          ...rows,
        ];
        f.rows = f.tail;
        f.loaded = true;
        f.path = f.address.slice(4);
        f.agent = "claude";
        f.error = null;
        if (this.follow) this.toNewest();
        cx.notify();
      } catch (/** @type {any} */ e) {
        f.error = { code: "read", message: String(e?.message ?? e) };
        f.loaded = true;
        cx.notify();
      } finally {
        this.busy = false;
      }
      return;
    }
    this.busy = true;
    this.lastPoll = Date.now();
    try {
      const t0 = now();
      const answer = await repository.feed(f.address, f.cursor);
      const t1 = now();
      const at = applyFeed(f, answer);
      record("feed.exec", t1 - t0);
      record("feed.apply", now() - t1, at >= 0 ? 1 : 0);
      if (at >= 0 && f === this.feed()) {
        if (this.follow) this.toNewest();
        cx.notify();
      }
    } finally {
      this.busy = false;
    }
  }

  toNewest() {
    const n = this.feed()?.rows.length ?? 0;
    if (n) this.scroll.scroll_to_item(n - 1, "top");
  }

  // The same with the Resources window open or closed (resources.js readingLayout).
  colWidth() {
    return readingLayout(this.width).width;
  }

  /** @param {ChatRow} row */
  height(row) {
    const w = this.colWidth(),
      open = this.open.has(row.id),
      k = textScale(),
      zoom = appZoom();
    const c = this.heights.get(row);
    if (c && c.w === w && c.open === open && c.k === k && c.zoom === zoom) return c.h;
    const h = rowHeight(row, w, open, k, zoom);
    this.heights.set(row, { w, open, k, zoom, h });
    return h;
  }

  // A row's content, without the list's fixed height. No handlers: list rows cannot have any.
  /** @param {ChatRow} row @param {import("../../ui/theme.js").Theme} t */
  body(row, t) {
    // Links only on the agent's replies (the helper sends them for no other row).
    /** @param {string} text @param {number} [w] */
    const md = (text, w = this.colWidth()) =>
      markdownView(row.id, text || "", t, w, textScale(), row.k === "assistant" ? row.links : null);
    switch (row.k) {
      case "user":
        if (row.from != null) return this.agentNote(row, t, md);
        return h_flex()
          .w_full()
          .justify_end()
          .py(ROW_PAD_Y)
          .child(
            v_flex()
              .max_w(bubbleWidth(this.colWidth()))
              .px(BUBBLE_PAD_X)
              .py(BUBBLE_PAD_Y)
              .gap(BUBBLE_GAP)
              .rounded(16)
              .bg(t.raised)
              .text_color(t.foreground)
              .child(md(row.text, bubbleTextWidth(this.colWidth())))
              .when(Boolean(row.images), (el) =>
                el.child(
                  div()
                    .text_size(IMAGES_FS)
                    .text_color(t.muted)
                    .child(row.images === 1 ? "1 image" : `${row.images} images`),
                ),
              ),
          );
      case "assistant":
        return div().w_full().py(ROW_PAD_Y).text_color(t.foreground).child(md(row.text));
      case "tools":
        return this.tools(row, t);
      case "sep":
        return h_flex()
          .w_full()
          .h(SEP_H)
          .items_center()
          .justify_center()
          .text_size(11.5)
          .text_color(t.dim)
          .child(row.text || "");
      case "footer":
        return div()
          .w_full()
          .h(FOOTER_H)
          .pt(2)
          .text_size(11.5)
          .text_color(t.dim)
          .child(row.text || "");
      case "status":
        return h_flex()
          .w_full()
          .h(STATUS_H)
          .items_center()
          .justify_center()
          .text_size(12)
          .text_color(t.muted)
          .child(row.text || "");
      case "perm": {
        // A call without a result yet. Whether it waits for an approval is the card's job (cards.js).
        const what = oneLine(row.text || row.perm?.title || row.perm?.tool) || "a tool";
        const pending = row.perm?.state === "pending";
        return h_flex()
          .w_full()
          .h(CARD_ROW_H)
          .items_center()
          .child(
            chip(t)
              .child(
                pending
                  ? svg(flockIcon("spinner")).size(11).text_color(t.working).spin(SPIN_MS)
                  : svg(flockIcon("check")).size(12).text_color(t.done),
              )
              .child(
                div()
                  .max_w(Math.floor(this.colWidth() * 0.8))
                  .truncate()
                  .child(pending ? `Running · ${what}` : what),
              ),
          );
      }
      case "question":
        return this.note(
          t,
          row.question?.state === "pending" ? "The agent asks a question" : "Question answered",
        );
      default:
        return div().h(OTHER_H);
    }
  }

  /** @param {import("../../ui/theme.js").Theme} t @param {unknown} text */
  note(t, text) {
    return h_flex()
      .w_full()
      .h(CARD_ROW_H)
      .items_center()
      .child(
        div()
          .px(12)
          .py(6)
          .rounded(10)
          .border(1)
          .border_color(t.border)
          .text_size(12.5)
          .text_color(t.muted)
          .truncate()
          .child(oneLine(text)),
      );
  }

  // A note from another agent: one line, "↳ name: first line", like a tool chip; open, the whole note under it.
  /** @param {ChatRow} row @param {import("../../ui/theme.js").Theme} t @param {(text: string, w?: number) => import("gpui-kit").NativeElement} md */
  agentNote(row, t, md) {
    const open = this.open.has(row.id);
    const box = v_flex()
      .w_full()
      .py(CHIP_PAD_Y)
      .gap(CHIP_GAP)
      .child(
        h_flex().child(
          chip(t)
            .child(
              div()
                .max_w(this.colWidth() - 40)
                .truncate()
                .child(`↳ ${noteSender(row.from)}: ${oneLine(row.text)}`),
            )
            .child(
              div()
                .flex_none()
                .text_color(t.dim)
                .child(open ? "▴" : "▾"),
            ),
        ),
      );
    if (!open) return box;
    return box.child(
      div()
        .pl(OPEN_INDENT)
        .text_color(t.muted)
        .child(md(row.text, this.colWidth() - OPEN_INDENT)),
    );
  }

  /** @param {ChatRow} row @param {import("../../ui/theme.js").Theme} t */
  tools(row, t) {
    const open = this.open.has(row.id);
    /** @type {Record<string, any>[]} */
    const chips = row.chips || [];
    const running = chips.some((c) =>
      (c.calls || []).some((/** @type {Record<string, any>} */ k) => !k.done),
    );
    const box = v_flex()
      .w_full()
      .py(CHIP_PAD_Y)
      .gap(CHIP_GAP)
      .child(
        h_flex()
          .gap(6)
          .flex_wrap()
          .children(
            chips.map((c) =>
              chip(t)
                .child(svg(chipIcon(c.symbol)).size(13).flex_none())
                .child(oneLine(c.text))
                .when(running, (el) =>
                  el.child(svg(flockIcon("spinner")).size(11).text_color(t.working).spin(SPIN_MS)),
                )
                .child(
                  div()
                    .text_color(t.dim)
                    .child(open ? "▴" : "▾"),
                ),
            ),
          ),
      );
    if (!open) return box;
    const calls = chips.flatMap((c) => c.calls || []);
    // One line a call: a row is CALL_H tall (estimate.js counts it so), and clips whatever does not fit.
    return box.child(
      v_flex()
        .pl(OPEN_INDENT)
        .gap(0)
        .children(
          calls.map((k) =>
            h_flex()
              .h(CALL_H)
              .overflow_hidden()
              .gap(8)
              .items_center()
              .text_size(12)
              .child(
                div()
                  .flex_none()
                  .text_color(t.foreground)
                  .child(oneLine(k.name) || "tool"),
              )
              .child(
                div().flex_1().min_w(0).truncate().text_color(t.muted).child(oneLine(k.summary)),
              )
              .child(
                k.error
                  ? div().flex_none().text_color(t.blocked).child("failed")
                  : k.done
                    ? svg(flockIcon("check")).size(12).flex_none().text_color(t.done)
                    : svg(flockIcon("spinner"))
                        .size(11)
                        .flex_none()
                        .text_color(t.working)
                        .spin(SPIN_MS),
              ),
          ),
        ),
    );
  }

  // One list row: the guessed height and the reading column.
  /** @param {ChatRow} row @param {import("../../ui/theme.js").Theme} t */
  item(row, t) {
    const r = readingLayout(this.width);
    const pad = Math.max(GUTTER, Math.floor((this.width - r.width) / 2));
    return div()
      .h(this.height(row))
      .w_full()
      .pl(pad)
      .pr(pad)
      .overflow_hidden()
      .child(this.body(row, t));
  }

  // Right-click on a message (the user's, the agent's, a note from another agent): "Copy message", its markdown
  // as written; on a code box "Copy code" for that box first. Other rows: no menu. The list gives the press
  // against the row's box; the row's padding (and the first row's bar) is taken off to get the text's y.
  // Copy message works whatever the selection: a drag across two text views, or a redraw while the agent
  // writes, can leave ⌘C with nothing to copy.
  /** @param {string} key @param {any} e */
  rowMenu(key, e) {
    const rows = this.feed()?.rows ?? [];
    const i = rows.findIndex((r) => r.id === key);
    const row = rows[i],
      y0 = e?.local_position?.y;
    if (!row || !(row.k === "assistant" || row.k === "user")) return null;
    /** @type {import("../../shell/state.js").MenuItem[]} */
    const items = [];
    const w = this.colWidth();
    const at =
      typeof y0 !== "number"
        ? null
        : row.k === "assistant"
          ? { y: y0 - ROW_PAD_Y, w }
          : row.from == null
            ? { y: y0 - ROW_PAD_Y - BUBBLE_PAD_Y, w: bubbleTextWidth(w) }
            : null;
    const code = at ? codeBlockAt(row.text || "", at.w, at.y, textScale(), appZoom()) : null;
    if (code !== null) items.push({ label: "Copy code", act: "copy", args: { text: code } });
    items.push({ label: "Copy message", act: "copy", args: { text: row.text || "" } });
    return openMenu(items);
  }

  /** @param {string} key @param {import("gpui-kit").Context} cx */
  click(key, cx) {
    const row = this.feed()?.rows.find((r) => r.id === key);
    if (!row) return;
    if (row.k === "tools" || (row.k === "user" && row.from != null)) {
      if (this.open.has(row.id)) this.open.delete(row.id);
      else this.open.add(row.id);
      cx.notify();
    }
  }

  // A failed `feed` in words people can act on; the sidecar's own message small below.
  /** @param {import("../../ui/theme.js").Theme} t @param {{ code: string, message?: string }} err */
  problem(t, err) {
    if (isRemoteProblem(err))
      return this.helper.problem(t, err, machineOf(this.address), this.refresh);
    // Helper on other machines: Never. One plain line: it is off, and where to turn it on.
    if (err.code === "remote-off")
      return this.center(
        t,
        err.message ||
          "Bakery does not run its helper on other machines. To change it: Bakery settings.",
      );
    const say =
      {
        "not-agent": "This terminal runs no agent.",
        "no-terminal": "This agent's terminal is gone.",
        "no-core": "herdr-core is not running.",
        core: "herdr-core did not answer. Trying again.",
        locate: "This agent's conversation was not found yet.",
        read: "This agent's conversation could not be read.",
        "no-sidecar":
          "The Flockbook helper is missing. Get it from github.com/minchenlee/flockbook/releases.",
        protocol: "The Flockbook helper does not match this version. Install both again.",
      }[err.code] ?? "The conversation could not be loaded.";
    return v_flex()
      .size_full()
      .items_center()
      .justify_center()
      .gap(6)
      .px(32)
      .child(div().text_size(13.5).text_color(t.foreground).child(say))
      .child(
        div()
          .max_w(560)
          .text_size(11.5)
          .text_color(t.dim)
          .truncate()
          .child(err.message || ""),
      );
  }

  /** @param {import("../../ui/theme.js").Theme} t @param {string} text */
  center(t, text) {
    return v_flex()
      .size_full()
      .items_center()
      .justify_center()
      .px(24)
      .text_size(13)
      .text_color(t.muted)
      .child(text);
  }

  /** @param {import("../../ui/theme.js").Theme} t @param {Feed} f */
  list(t, f) {
    const rows = f.rows,
      n = rows.length;
    const sizes = rows.map((r) => this.height(r));
    const box = v_flex()
      .relative()
      .flex_1()
      .min_h(0)
      .on_scroll_wheel((e, cx) => {
        const up = e?.delta?.y > 0;
        if (this.follow && up) {
          this.follow = false;
          cx.notify();
        }
        // Older rows load only when you scroll up while the first row is on screen.
        if (up && this.topSeen && f.start) this.wantOlder = true;
      })
      .child(
        v_virtual_list(
          "chat",
          n,
          sizes,
          (i) => rows[i].id,
          (range) => {
            const t0 = now();
            if (range.end >= n) this.follow = true;
            this.topSeen = range.start === 0;
            // All rows fit on screen: a list that does not scroll gets no wheel to load older rows, so load them here.
            const fits =
              range.end >= n ||
              sizes.reduce((a, b) => a + b, 0) <
                /** @type {number} */ (shared(KEY_WIN_H) ?? 800) + FILL_PX;
            if (
              this.topSeen &&
              fits &&
              !this.wantOlder &&
              !this.olderBusy &&
              this.autoOlder < AUTO_OLDER &&
              olderFrom(f) !== null
            ) {
              this.autoOlder++;
              this.wantOlder = true;
            }
            const out = [];
            for (let i = range.start; i < range.end; i++) out.push(this.item(rows[i], t));
            record("chat.rows", now() - t0, range.end - range.start);
            return out;
          },
        )
          .track_scroll(this.scroll)
          .on_item_click((key, cx) => this.click(key, cx))
          .on_item_secondary_click((key, e) => this.rowMenu(key, e)),
      )
      .child(Scrollbar.vertical("chat").absolute().inset_0());
    // A round ↓ that fades in while you read older messages and out when you are back at the end.
    if (n) {
      box.child(
        h_flex()
          .absolute()
          .bottom(12)
          .left(0)
          .right(0)
          .justify_center()
          .child(
            div()
              .id("jump")
              .size(34)
              .flex()
              .items_center()
              .justify_center()
              .rounded(17)
              .bg(t.raised)
              .border(1)
              .border_color(t.border)
              .shadow_sm()
              .text_color(t.foreground)
              .opacity(this.follow ? 0 : 1)
              .transition("opacity", FADE)
              .when(!this.follow, (el) => el.hover((s) => s.bg(t.hover)))
              .on_click((_e, cx) => {
                if (this.follow) return;
                this.follow = true;
                this.toNewest();
                cx.notify();
              })
              .child(svg(flockIcon("arrow-down")).size(15)),
          ),
      );
    }
    // While older rows load: a small note under the bar's tabs. Drawn only then: a hidden spinner still costs frames.
    if (this.olderBusy)
      box.child(
        h_flex()
          .absolute()
          .top(6)
          .left(0)
          .right(0)
          .justify_center()
          .child(
            h_flex()
              .id("older")
              .h(26)
              .px(12)
              .gap(6)
              .items_center()
              .rounded(13)
              .bg(t.raised)
              .border(1)
              .border_color(t.border)
              .text_size(12)
              .text_color(t.muted)
              .child(svg(flockIcon("spinner")).size(11).spin(SPIN_MS))
              .child("Loading earlier messages"),
          ),
      );
    return box;
  }

  /** @param {import("gpui-kit").Context} cx */
  render(cx) {
    const t0 = now();
    try {
      return this.draw(cx);
    } finally {
      record("chat.render", now() - t0);
    }
  }

  /** @param {import("gpui-kit").Context} cx */
  draw(cx) {
    const t = tokens();
    // The chat off: this screen shows only to ask before a helper goes (the tab menu's Remove helper).
    if (!chatOn())
      return v_flex()
        .id("root")
        .size_full()
        .items_center()
        .justify_center()
        .bg(t.background)
        .child(this.helper.removeCard(t, this.refresh) ?? div());
    const f = this.feed();
    let main;
    if (!f) main = this.center(t, "No agent to show. Start one with +.");
    else if (f.error && !f.rows.length) main = this.problem(t, f.error);
    else if (!f.loaded) main = this.center(t, "Loading…");
    else if (!f.rows.length)
      main = this.center(
        t,
        f.path
          ? "No messages yet."
          : "Bakery has not found this agent's log yet. A new agent writes one after its first message.",
      );
    else main = this.list(t, f);
    /** @param {unknown} _e @param {import("gpui-kit").Context} cx */
    const stop = (_e, cx) => cx.stop_propagation();
    return (
      watchEdge(v_flex().id("root").relative().size_full().min_w(0).bg(t.background))
        // on_size_change reports the size unzoomed; the column is laid out in zoomed units (zoom 1.4 made it narrow and off-center).
        .on_size_change((size, cx) => {
          noteWindowHeight(size, BAR_H);
          const w = size.width / appZoom();
          if (Math.abs(w - this.width) >= 1) {
            this.width = w;
            cx.notify();
          }
        })
        .on_drop((e, cx) => this.composer.addFiles(e?.paths, cx))
        // The chat input keeps ⌘⌥↑/↓ from the app's keys, so the chat switches spaces itself.
        .on_key_down((e, cx) => {
          // A key typed here holds the card's flip a moment (cards.js TYPED_MS).
          this.cards.keyAt = Date.now();
          const go = spaceKey(e);
          if (go) {
            cx.stop_propagation?.();
            run(go);
          }
        })
        // Another agent's chat fades in; a new card fades in and rises into place.
        // No press stop on the content: an ancestor's stop_propagation on the left press makes TextView text
        // unselectable (Herdr 0.1.13 to 0.1.16 at least). No stop is needed: the block has no window_drag, only
        // the top bar above the screens moves the window.
        .child(
          v_flex()
            .flex_1()
            .min_h(0)
            .child(
              this.appear
                .wrap(main, "chat-body", this.address, cx)
                .flex_1()
                .min_h(0)
                .flex()
                .flex_col(),
            ),
        )
        .when(Boolean(this.helper.removeCard(t, this.refresh)), (el) =>
          el.child(
            h_flex()
              .w_full()
              .px(16)
              .pt(8)
              .justify_center()
              .on_mouse_down("left", stop)
              .child(
                /** @type {import("gpui-kit").NativeElement} */ (
                  this.helper.removeCard(t, this.refresh)
                ),
              ),
          ),
        )
        .when(Boolean(f?.rows.length) && this.away?.address === this.address, (el) =>
          el.child(
            h_flex()
              .w_full()
              .px(16)
              .pt(8)
              .justify_center()
              .on_mouse_down("left", stop)
              .child(
                sinceCard(
                  t,
                  sinceLeft(
                    /** @type {Feed} */ (f).rows,
                    /** @type {import("../presenter/since.js").Away} */ (this.away),
                    glanceFor(this.address),
                  ),
                  summaryFor(this.address),
                  (/** @type {string} */ id, /** @type {import("gpui-kit").Context} */ cx) =>
                    this.jumpTo(id, cx),
                  (/** @type {import("gpui-kit").Context} */ cx) => {
                    this.away = null;
                    cx.notify();
                  },
                ),
              ),
          ),
        )
        .when(
          Boolean(f) &&
            /** @type {Feed} */ (f).error?.code !== "not-agent" &&
            !isRemoteProblem(/** @type {Feed} */ (f).error),
          (el) => {
            const card = this.cards.view(/** @type {string} */ (this.address), t, "chat-card");
            if (card)
              el.child(
                this.appear.wrap(
                  h_flex()
                    .w_full()
                    .px(16)
                    .pt(8)
                    .justify_center()
                    .on_mouse_down("left", stop)
                    .child(card),
                  "chat-card-in",
                  `${this.address}:${this.cards.key?.(/** @type {string} */ (this.address)) ?? ""}`,
                  cx,
                  10,
                ),
              );
            // Its height: the Resources window ends above it (resources.js placement).
            // A run's log: no reply box. A live herdr CLI run that asks gets its answer card here; else a
            // line (an ended run cannot take a reply), with Ask for what the ticket waits for.
            const lt = logTarget();
            const ask = lt && String(this.address).startsWith("log:") ? this.cliAsk.view(t) : null;
            if (ask)
              return el.child(
                h_flex()
                  .id("log-ask")
                  .w_full()
                  .px(16)
                  .pt(8)
                  .pb(14)
                  .justify_center()
                  .on_mouse_down("left", stop)
                  .child(ask),
              );
            if (lt && String(this.address).startsWith("log:"))
              return el.child(
                h_flex()
                  .id("log-bar")
                  .w_full()
                  .px(16)
                  .pt(8)
                  .pb(14)
                  .justify_center()
                  .child(
                    h_flex()
                      .w_full()
                      .max_w(800)
                      .px(14)
                      .h(44)
                      .gap(10)
                      .items_center()
                      .rounded(16)
                      .bg(t.raised)
                      .border(1)
                      .border_color(t.border)
                      .child(
                        div()
                          .flex_1()
                          .min_w(0)
                          .truncate()
                          .text_size(13)
                          .text_color(t.muted)
                          .child(lt.note ?? "This run has ended. Its agent cannot take a reply."),
                      )
                      .when(Boolean(lt.waits), (b) =>
                        b.child(
                          div()
                            .id("log-needs")
                            .px(12)
                            .h(28)
                            .flex()
                            .items_center()
                            .rounded(14)
                            .bg(t.accent)
                            .text_color(String(t.background).length > 7 ? "#0b0f14" : t.background)
                            .text_size(12.5)
                            .cursor_pointer()
                            .on_click(() => {
                              const r = bakery.findRow(/** @type {string} */ (lt.identifier));
                              if (r) openDetail(r, "ask");
                            })
                            .child("Answer under Ask"),
                        ),
                      ),
                  ),
              );
            return el.child(
              div()
                .id("composer-size")
                .w_full()
                .on_mouse_down("left", stop)
                .on_size_change(noteInputHeight)
                .child(this.composer.render(currentAgent(), t)),
            );
          },
        )
    );
  }
}
