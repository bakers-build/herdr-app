// ticket/view/page: the ticket detail page's "ticket" screen (TicketView: a summary of the ticket), under the
// ticket.head block (identifier, title, the ticket's properties, Ticket | Run | Ask), beside the "chat" (its run)
// and "asks" (the Asks, filtered to the ticket's project) screens. Opened from the sidebar's Ticket and Run
// buttons, from Tickets and from the switcher.
import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { shared, setShared, exec, settings } from "herdr";
import { tokens } from "../../ui/theme.js";
import { findRow } from "../bakery.js";
import { KEY_TICKET, openDetail } from "../state.js";
import { light } from "../presenter/bakery.js";
import { YELLOW } from "../../ui/components/marks.js";
import { mdSections, acsOf, acShort } from "../presenter/doc.js";
import { bakeryTicket as readTicket, bakeryComments as comments } from "../repository.js";
import { markdownView } from "../../ui/markdown/view.js";
import { READ_W } from "../../core/markdown/measure.js";
import { textScale } from "../../chat/state.js";

/** A ticket as bakers' API gives it, and a comment of it: JSON, so their fields are read as they come.
 *  @typedef {Record<string, any>} Ticket */
/** What the page keeps of a ticket: one load (or the load in progress, or its error).
 *  @typedef {{ loading?: number, at?: number, ticket?: Ticket | null, summary?: Ticket | null, qualification?: Ticket | null, error?: string }} Doc */

// The reading column, centered by the layout; its width in layout units for Markdown (on_size_change
// reports the zoomed size).
const zoom = () => {
  const z = Number(settings?.()?.zoom);
  return z > 0 ? z : 1;
};
/** @param {number} paneW */
const colW = (paneW) => Math.max(240, Math.min(READ_W, paneW / zoom() - 48));
/** @param {import("gpui-kit").Element} child */
export const column = (child) =>
  h_flex().w_full().px(24).justify_center().child(child.w_full().max_w(READ_W));

// The ticket and bakers' own summary of it, shared by the head and the page: { [identifier]:
// { loading: ms } | { at, ticket, summary, qualification } | { at, error } }.
const KEY_DOC = "bakers.ticket.doc";
/** @param {string} id @returns {Doc | null} */
export const docOf = (id) =>
  /** @type {Record<string, Doc> | undefined} */ (shared(KEY_DOC))?.[id] ?? null;
/** @param {string} id @param {Doc} v */
const setDoc = (id, v) => setShared(KEY_DOC, { ...(shared(KEY_DOC) ?? {}), [id]: v });

/** Reads the ticket and its newest summary and qualification comments, at most every half minute. */
/** @param {import("gpui-kit").Context} cx @param {string | null | undefined} id */
export function loadDoc(cx, id) {
  if (!id) return;
  const d = docOf(id);
  if (d?.loading && Date.now() - d.loading < 20000) return;
  if (d && !d.loading && Date.now() - /** @type {number} */ (d.at) < 30000) return;
  setDoc(id, { ...(d ?? {}), loading: Date.now() });
  cx.spawn(async (cx2) => {
    try {
      const [ticket, list] = await Promise.all([
        readTicket(id),
        comments(id, ["summary", "qualification"], 10),
      ]);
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

// What the ticket waits for, in words, with the one action for it: [text, button, tab] or null.
/** @param {import("../model.js").BakeryRow | null | undefined} r @returns {[string, string, string] | null} */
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
  /** @param {unknown} _props @param {import("gpui-kit").Context} cx */
  init(_props, cx) {
    /** @type {number} */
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
    const sum = doc?.summary ? mdSections(doc.summary.body) : {};
    const qual = doc?.qualification ? mdSections(doc.qualification.body) : {};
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
                    /** @type {import("../model.js").BakeryRow} */ (r),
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
