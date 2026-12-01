// The ticket detail page: the "tickethead" block (identifier, title, the ticket's properties, Ticket |
// Run | Ask) over one of three screens: "ticket" (this file's TicketView: a summary of the ticket),
// "chat" (its run) and "asks" (the bakers-ask mod, filtered to the ticket's project). Opened from the
// sidebar's Ticket and Run buttons, from Tickets and from the switcher.
import { div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { shared, setShared, terminals, exec, settings } from "herdr";
import { KEY_DETAIL, leaveDetail, shownScreen, currentTerminal, icon, tokens } from "./state.js";
import { rows as ticketRows, findRow, openDetail, KEY_TICKET, why, light } from "./bk/data.js";
import { mono, lightMark, segmented, YELLOW } from "./bk/ui.js";
import { mdSections, acsOf, acShort } from "./bk/ticketdoc.js";
import { call } from "./bk/cli.js";
import { markdownView } from "./mdblocks.js";
import { READ_W } from "./estimate.js";
import { textScale } from "./config.js";

/** A ticket as bakers' API gives it, and a comment of it: JSON, so their fields are read as they come.
 *  @typedef {Record<string, any>} Ticket */
/** What the page keeps of a ticket: one load (or the load in progress, or its error).
 *  @typedef {{ loading?: number, at?: number, ticket?: Ticket | null, summary?: Ticket | null, qualification?: Ticket | null, error?: string }} Doc */

const HEAL_GRACE_MS = 1500; // a screen just switched: the tab under it may not have followed yet
// The reading column, centered by the layout; its width in layout units for Markdown (on_size_change
// reports the zoomed size).
const zoom = () => {
  const z = Number(settings?.()?.zoom);
  return z > 0 ? z : 1;
};
/** @param {number} paneW */
const colW = (paneW) => Math.max(240, Math.min(READ_W, paneW / zoom() - 48));
/** @param {import("gpui-kit").Element} child */
const column = (child) =>
  h_flex().w_full().px(24).justify_center().child(child.w_full().max_w(READ_W));

// The ticket and bakers' own summary of it, shared by the head and the page: { [identifier]:
// { loading: ms } | { at, ticket, summary, qualification } | { at, error } }.
const KEY_DOC = "bakers.ticket.doc";
/** @param {string} id @returns {Doc | null} */
const docOf = (id) =>
  /** @type {Record<string, Doc> | undefined} */ (shared(KEY_DOC))?.[id] ?? null;
/** @param {string} id @param {Doc} v */
const setDoc = (id, v) => setShared(KEY_DOC, { ...(shared(KEY_DOC) ?? {}), [id]: v });

/** Reads the ticket and its newest summary and qualification comments, at most every half minute. */
/** @param {import("gpui-kit").Context} cx @param {string | null | undefined} id */
function loadDoc(cx, id) {
  if (!id) return;
  const d = docOf(id);
  if (d?.loading && Date.now() - d.loading < 20000) return;
  if (d && !d.loading && Date.now() - /** @type {number} */ (d.at) < 30000) return;
  setDoc(id, { ...(d ?? {}), loading: Date.now() });
  cx.spawn(async (cx2) => {
    try {
      const [ticket, c] = await Promise.all([
        call("tool_api__bakers_ticket_read", { ticket: id }),
        call("tool_api__bakers_comment_read", {
          ticket: id,
          type: ["summary", "qualification"],
          newest: 10,
        }),
      ]);
      const list = c?.comments ?? [];
      /** @param {string} type */
      const last = (type) => [...list].reverse().find((x) => x.type === type) ?? null;
      setDoc(id, {
        at: Date.now(),
        ticket,
        summary: last("summary"),
        qualification: last("qualification"),
      });
    } catch (/** @type {any} */ e) {
      setDoc(id, { at: Date.now(), error: String(e?.message ?? e) });
    }
    cx2.notify();
  });
}

// The row of the open detail page: the loaded one, else what the detail state knows.
/** @param {import("./types.js").Detail} d @returns {import("./types.js").Row} */
const detailRow = (d) =>
  findRow(d.identifier) ??
  /** @type {import("./types.js").Row} */ ({
    identifier: d.identifier,
    project: { id: d.project, name: "" },
    labels: /** @type {string[]} */ ([]),
  });
/** @param {string | null} project */
const asksIn = (project) => ticketRows({ project }).filter((r) => why(r)).length;
/** @param {number | null | undefined} ms */
const ago = (ms) => {
  if (!ms) return "";
  const m = Math.floor((Date.now() - ms) / 60000);
  return m < 1
    ? "now"
    : m < 60
      ? `${m}m`
      : m < 1440
        ? `${Math.floor(m / 60)}h`
        : `${Math.floor(m / 1440)}d`;
};
/** @param {string} b */
const shortBranch = (b) => (b && b.length > 38 ? `${b.slice(0, 24)}…${b.slice(-12)}` : b);

export class TicketHead {
  /** @param {import("gpui-kit").Context} cx */
  constructor(cx) {
    this.width = 900;
    /** @type {string | null} */
    this.screen = null;
    this.since = 0;
    this.copied = 0;
    cx?.timer?.every?.(400, (cx2) => {
      this.heal();
      const d = /** @type {import("./types.js").Detail | null | undefined} */ (shared(KEY_DETAIL));
      if (d) loadDoc(cx2, d.identifier);
      cx2.notify();
    });
  }

  // The page goes once something else shows: another screen, or the chat moved to another agent.
  heal() {
    const d = /** @type {import("./types.js").Detail | null | undefined} */ (shared(KEY_DETAIL));
    if (!d) return;
    const s = shownScreen();
    if (s !== this.screen) {
      this.screen = s;
      this.since = Date.now();
    }
    // The run tab shows the run as a chat or, switched to Terminal, as the tab's terminal ("tab").
    if (s !== "ticket" && s !== "chat" && s !== "asks" && !(s === "tab" && d.tab === "run"))
      return leaveDetail();
    if (s === "asks" && d.tab !== "ask") return leaveDetail();
    if ((s !== "chat" && s !== "tab") || Date.now() - this.since < HEAL_GRACE_MS) return;
    if (d.tab !== "run") return leaveDetail();
    const log = /** @type {{ identifier?: string } | null} */ (
      s === "chat" ? shared("bakers.chat.log") : null
    );
    if (log) {
      if (log.identifier !== d.identifier) leaveDetail();
      return;
    }
    const a = currentTerminal();
    const label = a
      ? terminals().find((x) => x.address === a.address)?.labels?.["bakers.ticket"]
      : null;
    if (a && label !== d.identifier) leaveDetail();
  }

  // The properties under the title: the state as a capsule, then quiet values (their names in tooltips).
  /** @param {import("./types.js").Row} r @param {Ticket | null} tk @param {import("./types.js").Theme} t */
  properties(r, tk, t) {
    const state = r.state ?? tk?.state;
    const branch = r.branch ?? tk?.branch_name;
    const type = tk?.type ?? r.type;
    const assignee = tk?.assignee?.name ?? r.assignee;
    /** @param {string} id @param {string} tip @param {string} text */
    const value = (id, tip, text) =>
      div().id(`tp-${id}`).flex_none().text_size(12.5).text_color(t.muted).tooltip(tip).child(text);
    const parts = /** @type {import("gpui-kit").Element[]} */ (
      [
        type ? value("type", "Type", type) : null,
        tk?.recipe ? value("recipe", "Recipe", tk.recipe) : null,
        assignee ? value("assignee", "Assignee", assignee) : null,
        branch
          ? h_flex()
              .id("tp-branch")
              .flex_none()
              .min_w(0)
              .gap(4)
              .items_center()
              .cursor_pointer()
              .tooltip(
                Date.now() - this.copied < 2000 ? "Copied" : `Branch ${branch} · click to copy`,
              )
              .hover((s) => s.opacity(0.75))
              .on_click((_e, cx) => {
                cx.write_to_clipboard?.(branch);
                this.copied = Date.now();
                cx.notify();
              })
              .child(svg(icon("branch")).size(12).text_color(t.muted))
              .child(
                div()
                  .font_family("Menlo")
                  .text_size(12)
                  .text_color(t.muted)
                  .child(shortBranch(branch)),
              )
          : null,
        r.changed ? value("changed", "Last changed", ago(r.changed)) : null,
      ].filter(Boolean)
    );
    /** @param {number} i */
    const dot = (i) =>
      div().id(`tp-dot-${i}`).flex_none().text_size(12.5).text_color(t.dim).child("·");
    return h_flex()
      .gap(7)
      .items_center()
      .min_w(0)
      .when(Boolean(state), (el) =>
        el.child(
          div()
            .id("tp-state")
            .flex_none()
            .h(20)
            .px(8)
            .flex()
            .items_center()
            .rounded(10)
            .bg(t.selected)
            .text_size(12)
            .font_semibold()
            .text_color(t.foreground)
            .tooltip("State")
            .child(state),
        ),
      )
      .children(parts.flatMap((p, i) => (i ? [dot(i), p] : [p])));
  }

  /** @param {import("gpui-kit").Context} _cx */
  render(_cx) {
    const t = tokens();
    const d = /** @type {import("./types.js").Detail | null | undefined} */ (shared(KEY_DETAIL));
    const root = v_flex()
      .id("ticket-head")
      .size_full()
      .bg(t.background)
      .justify_center()
      .on_size_change((size, cx) => {
        if (Math.abs(size.width - this.width) >= 1) {
          this.width = size.width;
          cx.notify();
        }
      });
    if (!d) return root;
    const r = detailRow(d);
    const tk = docOf(d.identifier)?.ticket ?? null;
    const asks = asksIn(d.project);
    // Run only while a run goes on, Ask only while something in the project waits: greyed out otherwise.
    const canRun = Boolean(r.run || r.terminal || r.cli);
    const where = r.project?.name || "";
    const tips = {
      ticket: "The ticket in short",
      run: canRun ? "The run's chat" : "No run right now",
      ask: asks
        ? `${asks} waiting in ${where || "this project"}`
        : `Nothing waits in ${where || "this project"}`,
    };
    return root.child(
      column(
        h_flex()
          .gap(14)
          .items_center()
          .child(
            v_flex()
              .flex_1()
              .min_w(0)
              .gap(4)
              .child(
                h_flex()
                  .gap(8)
                  .items_center()
                  .child(lightMark(light(r), t))
                  .child(mono(r.identifier, t))
                  .when(Boolean(where), (el) =>
                    el.child(div().text_size(12).text_color(t.muted).child(`· ${where}`)),
                  ),
              )
              .child(
                div()
                  .min_w(0)
                  .truncate()
                  .text_size(16)
                  .font_semibold()
                  .text_color(t.foreground)
                  .child(r.title ?? tk?.title ?? ""),
              )
              .child(this.properties(r, tk, t)),
          )
          .child(
            segmented(
              t,
              d.tab,
              [
                ["ticket", "Ticket"],
                ["run", "Run", !canRun],
                ["ask", "Ask", !asks, asks],
              ],
              (k) => openDetail(r, k),
              "detail",
              tips,
            ),
          ),
      ),
    );
  }
}

// What the ticket waits for, in words, with the one action for it: [text, button, tab] or null.
/** @param {import("./types.js").Row | null | undefined} r @returns {[string, string, string] | null} */
function nextStep(r) {
  if (!r) return null;
  if (r.terminal?.status === "blocked") return ["The agent asks you something.", "Answer", "ask"];
  if (r.cli?.status === "blocked")
    return ["The agent asks you something in the herdr CLI.", "Answer", "ask"];
  if (r.attention === "question") return ["The ticket asks you a question.", "Answer", "ask"];
  if (r.attention === "plan_ready")
    return ["A plan waits for your approval.", "Review plan", "ask"];
  if (r.attention === "review") return ["The ticket is ready for your review.", "Review", "ask"];
  if (r.run || r.terminal || r.cli) return ["The agent is working on it.", "Open run", "run"];
  return null;
}
const NOTHING = /^(none|n\/a|-|keine)\.?$/i;

export class TicketView {
  /** @param {import("gpui-kit").Context} cx */
  constructor(cx) {
    this.width = 900;
    /** @type {Set<string>} */
    this.acOpen = new Set(); // "<identifier>:<AC id>" shown in full
    /** @type {Map<string, boolean>} */
    this.descOpen = new Map(); // identifier -> the description shows (default: only without a summary)
    cx?.timer?.after?.(50, (cx2) =>
      loadDoc(cx2, /** @type {string | null | undefined} */ (shared(KEY_TICKET))),
    );
    cx?.timer?.every?.(3000, (cx2) =>
      loadDoc(cx2, /** @type {string | null | undefined} */ (shared(KEY_TICKET))),
    );
  }

  /** @param {import("gpui-kit").Context} _cx */
  render(_cx) {
    const t = tokens();
    const id = /** @type {string | null | undefined} */ (shared(KEY_TICKET));
    const root = v_flex()
      .id("ticket-page")
      .size_full()
      .bg(t.background)
      .on_size_change((size, cx) => {
        if (Math.abs(size.width - this.width) >= 1) {
          this.width = size.width;
          cx.notify();
        }
      });
    if (!id)
      return root
        .items_center()
        .justify_center()
        .text_size(13)
        .text_color(t.muted)
        .child("Open a ticket from Tickets or the sidebar.");
    const w = colW(this.width);
    const r = findRow(id);
    const doc = docOf(id);
    const tk = doc?.ticket ?? null;
    const sum = /** @type {Record<string, string>} */ (
      doc?.summary ? mdSections(doc.summary.body) : {}
    );
    const qual = /** @type {Record<string, string>} */ (
      doc?.qualification ? mdSections(doc.qualification.body) : {}
    );
    const qualAcs = acsOf(doc?.qualification?.body ?? "");
    const acs = qualAcs.length ? qualAcs : acsOf(doc?.summary?.body ?? "");
    const outcome = sum.outcome || qual.outcome || "";
    const problems = sum.problems && !NOTHING.test(sum.problems.trim()) ? sum.problems : "";
    const next = nextStep(r);
    const nextAction = (sum["next action"] || "").replace(/`/g, "");
    const descOpen = this.descOpen.get(id) ?? (!doc?.summary && !doc?.qualification);
    /** @param {string} text */
    const dim = (text) => div().text_size(12.5).text_color(t.muted).child(text);
    /** @param {string} text @param {number | null} [n] */
    const heading = (text, n = null) =>
      h_flex()
        .pt(8)
        .gap(8)
        .items_center()
        .child(div().text_size(11.5).font_semibold().text_color(t.muted).child(text.toUpperCase()))
        .when(n != null, (el) =>
          el.child(div().text_size(11.5).text_color(t.muted).child(String(n))),
        );
    /** @param {string} key @param {string} text @param {number} [width] */
    const md = (key, text, width = w) => markdownView(key, text, t, width, textScale());

    const body = v_flex().gap(12).pt(16).pb(48);
    // 1. The next step, with its one action.
    if (next || nextAction) {
      const tone =
        r && light(r) === "blocked" ? t.blocked : r && light(r) === "waiting" ? YELLOW : t.border;
      body.child(
        h_flex()
          .gap(12)
          .px(14)
          .py(12)
          .items_center()
          .rounded(12)
          .bg(t.raised)
          .border(1)
          .border_color(tone)
          .child(
            v_flex()
              .flex_1()
              .min_w(0)
              .gap(4)
              .child(div().text_size(11).font_semibold().text_color(t.muted).child("NEXT STEP"))
              .child(
                div()
                  .text_size(14)
                  .text_color(t.foreground)
                  .child(next ? next[0] : nextAction),
              )
              .when(Boolean(next && nextAction), (el) =>
                el.child(div().text_size(12.5).text_color(t.muted).child(nextAction)),
              ),
          )
          .when(Boolean(next), (el) =>
            el.child(
              div()
                .id("tk-next")
                .flex_none()
                .h(30)
                .px(14)
                .flex()
                .items_center()
                .rounded(15)
                .bg(t.accent)
                .text_size(13)
                .font_semibold()
                .text_color(t.background)
                .cursor_pointer()
                .hover((s) => s.opacity(0.9))
                .on_click(() =>
                  openDetail(
                    /** @type {import("./types.js").Row} */ (r),
                    /** @type {[string, string, string]} */ (next)[2],
                  ),
                )
                .child(/** @type {[string, string, string]} */ (next)[1]),
            ),
          ),
      );
    }
    if (!doc || (doc.loading && !doc.at)) body.child(dim("Reading the ticket…"));
    else if (doc.error) body.child(dim(`Could not read the ticket: ${doc.error}`));
    // 2. The outcome, 3. the acceptance criteria (one line each, a click shows the whole), 4. problems.
    if (outcome) body.child(heading("Outcome")).child(md(`tk-out-${id}`, outcome));
    if (acs.length) {
      body.child(heading("Acceptance criteria", acs.length));
      for (const a of acs) {
        const k = `${id}:${a.id}`,
          open = this.acOpen.has(k);
        body.child(
          v_flex()
            .id(`tk-ac-${a.id}`)
            .w_full()
            .px(10)
            .py(7)
            .gap(6)
            .rounded(8)
            .cursor_pointer()
            .hover((s) => s.bg(t.hover))
            .on_click((_e, cx) => {
              if (open) this.acOpen.delete(k);
              else this.acOpen.add(k);
              cx.notify();
            })
            .child(
              h_flex()
                .gap(10)
                .items_start()
                .child(
                  div()
                    .w(42)
                    .flex_none()
                    .pt(1)
                    .font_family("Menlo")
                    .text_size(11.5)
                    .text_color(t.muted)
                    .child(a.id),
                )
                .child(
                  div()
                    .flex_1()
                    .min_w(0)
                    .text_size(13)
                    .text_color(t.foreground)
                    .child(acShort(a.text)),
                )
                .child(
                  div()
                    .flex_none()
                    .text_size(12)
                    .text_color(t.muted)
                    .child(open ? "▾" : "▸"),
                ),
            )
            .when(open, (el) =>
              el.child(
                div()
                  .pl(52)
                  .child(md(`tk-ac-${id}-${a.id}`, a.text, w - 72)),
              ),
            ),
        );
      }
    }
    if (problems) body.child(heading("Problems")).child(md(`tk-prob-${id}`, problems));
    // 5. The description, folded while a summary exists (the one disclosure on the page).
    if (tk?.description) {
      body.child(
        h_flex()
          .id("tk-desc-toggle")
          .pt(8)
          .gap(6)
          .items_center()
          .cursor_pointer()
          .hover((s) => s.opacity(0.75))
          .on_click((_e, cx) => {
            this.descOpen.set(id, !descOpen);
            cx.notify();
          })
          .child(
            div()
              .text_size(11.5)
              .font_semibold()
              .text_color(t.muted)
              .child(`${descOpen ? "▾" : "▸"} DESCRIPTION`),
          ),
      );
      if (descOpen) body.child(md(`tk-desc-${id}`, tk.description));
    }
    // 6. The full ticket in bakers.
    if (tk?.url)
      body.child(
        h_flex()
          .pt(12)
          .child(
            div()
              .id("tk-web")
              .h(28)
              .px(12)
              .flex()
              .items_center()
              .rounded(8)
              .border(1)
              .border_color(t.border)
              .text_size(12.5)
              .text_color(t.muted)
              .cursor_pointer()
              .hover((s) => s.bg(t.hover).text_color(t.foreground))
              .on_click(() => {
                exec("open", [/** @type {Ticket} */ (tk).url]).catch(() => null);
              })
              .child("Open in bakers…"),
          ),
      );
    return root.child(
      v_flex().id("ticket-scroll").size_full().overflow_y_scrollbar().child(column(body)),
    );
  }
}
