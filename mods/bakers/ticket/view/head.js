// ticket/view/head: the ticket detail page's "tickethead" block (identifier, title, the ticket's properties,
// Ticket | Run | Ask) over one of three screens: "ticket" (ticket/view/page.js), "chat" (its run) and "asks" (the
// Asks, filtered to the ticket's project).
import { div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { shared, terminals } from "herdr";
import { shownScreen, currentTerminal } from "../../shell/state.js";
import { flockIcon, tokens } from "../../ui/theme.js";
import { rows as ticketRows, findRow } from "../bakery.js";
import { KEY_DETAIL, leaveDetail, openDetail, docOf, loadDoc } from "../state.js";
import { chatLog } from "../../chat/state.js";
import { asksOn } from "../../ask/state.js";
import { setting } from "../../shell/store.js";
import { why, light } from "../presenter/bakery.js";
import { mono, lightMark, segmented } from "../../ui/components/marks.js";
import { column } from "./page.js";

/** @typedef {import("./page.js").Ticket} Ticket */

const HEAL_GRACE_MS = 1500; // a screen just switched: the tab under it may not have followed yet
// The row of the open detail page: the loaded one, else what the detail state knows.
/** @param {import("../model.js").Detail} d @returns {import("../model.js").BakeryRow} */
const detailRow = (d) =>
  findRow(d.identifier) ??
  /** @type {import("../model.js").BakeryRow} */ ({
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
  /** @param {unknown} _props @param {import("gpui-kit").Context} cx */
  init(_props, cx) {
    /** @type {number} */
    this.width = 900;
    /** @type {string | null} */
    this.screen = null;
    /** @type {number} */
    this.since = 0;
    /** @type {number} */
    this.copied = 0;
    cx?.timer?.every?.(400, (cx2) => {
      this.heal();
      const d = /** @type {import("../model.js").Detail | null | undefined} */ (shared(KEY_DETAIL));
      if (d) loadDoc(cx2, d.identifier);
      cx2.notify();
    });
  }

  // The page goes once something else shows: another screen, or the chat moved to another agent.
  heal() {
    const d = /** @type {import("../model.js").Detail | null | undefined} */ (shared(KEY_DETAIL));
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
    const log = s === "chat" ? chatLog() : null;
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
  /** @param {import("../model.js").BakeryRow} r @param {Ticket | null} tk @param {import("../../ui/theme.js").Theme} t */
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
              .child(svg(flockIcon("branch")).size(12).text_color(t.muted))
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
    const d = /** @type {import("../model.js").Detail | null | undefined} */ (shared(KEY_DETAIL));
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
    // Ask only while Asks are on (an experiment, Bakery settings).
    /** @type {[string, string, boolean?, number?][]} */
    const tabs = [
      ["ticket", "Ticket"],
      ["run", "Run", !canRun],
    ];
    if (asksOn()) tabs.push(["ask", "Ask", !asks, asks]);
    const tips = {
      ticket: "The ticket in short",
      run: canRun
        ? setting("experimental_chat")
          ? "The run's chat"
          : "The run's terminal"
        : "No run right now",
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
          .child(segmented(t, d.tab, tabs, (k) => openDetail(r, k), "detail", tips)),
      ),
    );
  }
}
