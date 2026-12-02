// ticket/view/overview: the "overview" view (the Tickets screen): every tab of every space as a card, grouped by
// status or by space.
import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { spaces, shared, setShared } from "herdr";
import { watchEdge, noteWindowHeight, BAR_H } from "../../shell/state.js";
import { tokens } from "../../ui/theme.js";
import {
  rows as ticketRows,
  projects as ticketProjects,
  scope,
  setScope,
  data,
  KEY_PROJECT,
  refresh,
} from "../bakery.js";
import { light, why } from "../presenter/bakery.js";
import { openTicket } from "../state.js";
import { lightMark, labelChip, mono, segmented } from "../../ui/components/marks.js";

export const KEY_GROUP = "bakery.overview.group"; // "status" | "space"
const MAX_W = 1220;

/** @param {number} hour */
export function greeting(hour) {
  return hour < 5
    ? "Good evening"
    : hour < 12
      ? "Good morning"
      : hour < 18
        ? "Good afternoon"
        : "Good evening";
}

// "now", "13m", "5h", "2d" since `ms`; "" when unknown.
/** @param {number | null | undefined} ms @param {number} [now] */
export function ago(ms, now = Date.now()) {
  if (!ms) return "";
  const m = Math.floor((now - ms) / 60000);
  if (m < 1) return "now";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h` : `${Math.floor(h / 24)}d`;
}

// Every tab that is not put away, with its space.
export function allTabs() {
  return spaces().flatMap((s) =>
    (s.tabs ?? []).filter((t) => !t.settled).map((tab) => ({ space: s, tab })),
  );
}

/** @type {[string, (st: string | null | undefined) => boolean][]} */
const STATUS_GROUPS = [
  ["Needs you", (st) => st === "blocked"],
  ["Working", (st) => st === "working"],
  ["Done", (st) => st === "done"],
  ["Resting", (st) => st !== "blocked" && st !== "working" && st !== "done"],
];

// The sections to show: [{ title, items }], empty ones left out.
/** @typedef {{ space: import("herdr").SpaceInfo, tab: import("herdr").TabInfo }} TabItem */
/** @param {TabItem[]} items @param {string} by */
export function groups(items, by) {
  if (by === "space") {
    /** @type {Map<string, { title: string, items: TabItem[] }>} */
    const out = new Map();
    for (const it of items) {
      if (!out.has(it.space.id)) out.set(it.space.id, { title: it.space.name, items: [] });
      /** @type {{ items: TabItem[] }} */ (out.get(it.space.id)).items.push(it);
    }
    return [...out.values()];
  }
  return STATUS_GROUPS.map(([title, test]) => ({
    title,
    items: items.filter((it) => test(it.tab.status)),
  })).filter((g) => g.items.length);
}

// The bakers ticket overview (Pascal's point 3): the open tickets on my conductors across projects,
// "All" for every ticket I can read; filters: project, Mine | All. Needs you first, then running,
// then the rest. A row opens its run's chat (terminal.keep gives a run terminal a tab).

export const KEY_PICK = "bakers.needs.pick"; // the ticket the Needs you screen shows first

/** @type {[string, (r: import("../model.js").BakeryRow) => boolean][]} */
const SECTIONS = [
  ["Needs you", (r) => Boolean(why(r))],
  ["Running", (r) => !why(r) && Boolean(r.run || r.terminal || r.cli)],
  ["Open", (r) => !why(r) && !r.run && !r.terminal && !r.cli],
];

export class OverviewView {
  /** @param {unknown} _props @param {import("gpui-kit").Context} cx */
  init(_props, cx) {
    /** @type {number} */
    this.width = 900;
    // All tickets: its own set, kept warm in the background (every minute) so switching to it shows
    // data at once; while it shows, every 20 s.
    cx?.timer?.every?.(5000, (cx2) => {
      if (
        scope() === "all" ||
        !data("all") ||
        Date.now() - /** @type {{ at: number }} */ (data("all")).at > 60000
      )
        cx2.spawn(() => refresh(false, "all"));
    });
    cx?.spawn?.(() => refresh(false, "all"));
    cx?.timer?.every?.(30000, (cx) => cx.notify());
  }

  /** @param {import("../../ui/theme.js").Theme} t */
  projectChips(t) {
    const cur = /** @type {string | null} */ (shared(KEY_PROJECT) ?? null);
    /** @param {string | null} id @param {string} label @param {number} [count] */
    const chip = (id, label, count) =>
      h_flex()
        .id(`pf-${id ?? "all"}`)
        .h(26)
        .px(10)
        .gap(6)
        .items_center()
        .rounded(13)
        .text_size(12.5)
        .border(1)
        .border_color(cur === id ? t.accent : t.border)
        .bg(cur === id ? t.selected : t.chrome)
        .text_color(cur === id ? t.foreground : t.muted)
        .hover((s) => s.text_color(t.foreground))
        .on_click((_e, cx) => {
          setShared(KEY_PROJECT, id);
          cx.notify();
        })
        .child(label)
        .when(count != null, (el) => el.child(div().text_color(t.dim).child(String(count))));
    const ps = ticketProjects(scope());
    return h_flex()
      .flex_wrap()
      .gap(6)
      .items_center()
      .child(
        chip(
          null,
          "All projects",
          ps.reduce((n, p) => n + p.count, 0),
        ),
      )
      .children(ps.map((p) => chip(p.id, p.name, p.count)));
  }

  /** @param {import("../model.js").BakeryRow} r @param {import("../../ui/theme.js").Theme} t */
  row(r, t) {
    const w = why(r);
    return h_flex()
      .id(`tk-${r.identifier}`)
      .h(40)
      .px(12)
      .gap(10)
      .items_center()
      .rounded(8)
      .hover((s) => s.bg(t.hover))
      .cursor_pointer()
      .on_click(() => openTicket(r))
      .child(
        h_flex()
          .w(18)
          .flex_none()
          .justify_center()
          .child(lightMark(light(r), t)),
      )
      .child(div().w(100).flex_none().child(mono(r.identifier, t)))
      .child(
        h_flex()
          .flex_1()
          .min_w(0)
          .gap(8)
          .items_center()
          .child(
            div()
              .flex_1()
              .min_w(0)
              .truncate()
              .text_size(13.5)
              .text_color(t.foreground)
              .child(r.title),
          )
          .children(r.labels.slice(0, 2).map((l) => labelChip(l, t))),
      )
      .child(
        div()
          .w(118)
          .flex_none()
          .truncate()
          .text_size(12)
          .text_color(w ? t.blocked : t.muted)
          .child(
            w ??
              (r.terminal
                ? (r.terminal.status ?? "live")
                : r.cli
                  ? `${r.cli.status} (herdr CLI)`
                  : r.run
                    ? r.run.state
                    : ""),
          ),
      )
      .when(!shared(KEY_PROJECT), (el) =>
        el.child(
          div()
            .w(90)
            .flex_none()
            .truncate()
            .text_size(12)
            .text_color(t.muted)
            .child(r.project.name),
        ),
      )
      .child(div().w(80).flex_none().truncate().text_size(12).text_color(t.muted).child(r.state))
      .child(div().w(34).flex_none().text_size(11.5).text_color(t.dim).child(ago(r.changed)));
  }

  /** @param {import("gpui-kit").Context} _cx */
  render(_cx) {
    const t = tokens();
    const d = data(scope());
    const list = ticketRows({ which: scope() });
    const needs = list.filter((r) => why(r)).length;
    const running = list.filter((r) => r.run || r.terminal).length;
    /** @param {string} title @param {number} n */
    const head = (title, n) =>
      h_flex()
        .mt(6)
        .px(12)
        .gap(8)
        .items_center()
        .child(
          div()
            .text_size(11.5)
            .font_semibold()
            .text_color(title === "Needs you" ? t.blocked : t.muted)
            .child(title.toUpperCase()),
        )
        .child(div().text_size(11.5).text_color(t.dim).child(String(n)));
    const cols = h_flex()
      .px(12)
      .gap(10)
      .items_center()
      .text_size(10.5)
      .font_semibold()
      .text_color(t.dim)
      .child(div().w(18).flex_none())
      .child(div().w(100).flex_none().child("TICKET"))
      .child(div().flex_1().child("TITLE"))
      .child(div().w(118).flex_none().child("WAITS / RUN"))
      .when(!shared(KEY_PROJECT), (el) => el.child(div().w(90).flex_none().child("PROJECT")))
      .child(div().w(80).flex_none().child("STATE"))
      .child(div().w(34).flex_none().child("AGE"));
    const sections = SECTIONS.map(
      ([title, test]) =>
        /** @type {[string, import("../model.js").BakeryRow[]]} */ ([title, list.filter(test)]),
    )
      .filter(([, items]) => items.length)
      .map(([title, items]) =>
        v_flex()
          .gap(1)
          .child(head(title, items.length))
          .children(items.map((r) => this.row(r, t))),
      );

    const body = v_flex()
      .w_full()
      .max_w(MAX_W)
      .px(32)
      .gap(18)
      .pt(20)
      .pb(48)
      .child(
        h_flex()
          .items_start()
          .child(
            v_flex()
              .flex_1()
              .gap(4)
              .child(div().text_size(26).font_semibold().text_color(t.foreground).child("Tickets"))
              .child(
                div()
                  .text_size(13.5)
                  .text_color(t.muted)
                  .child(
                    `${list.length} ${list.length === 1 ? "ticket" : "tickets"} · ${needs} need you · ${running} running${d ? ` · updated ${ago(d.at) || "now"}` : ""}`,
                  ),
              ),
          )
          .child(
            h_flex()
              .gap(8)
              .items_center()
              .child(
                div()
                  .id("tk-refresh")
                  .text_size(12.5)
                  .text_color(t.muted)
                  .hover((s) => s.text_color(t.foreground))
                  .on_click(() => {
                    void refresh(true, scope());
                  })
                  .child("Refresh"),
              )
              .child(
                segmented(
                  t,
                  scope(),
                  [
                    ["mine", "My conductors"],
                    ["all", "All tickets"],
                  ],
                  (k) => setScope(k),
                ),
              ),
          ),
      )
      .child(this.projectChips(t))
      .when(Boolean(d?.error), (el) =>
        el.child(
          div()
            .p(10)
            .rounded(8)
            .border(1)
            .border_color(t.blocked)
            .text_size(12.5)
            .text_color(t.blocked)
            .child(`bakers: ${/** @type {{ error: string | null }} */ (d).error}`),
        ),
      )
      .child(cols)
      .children(
        sections.length
          ? sections
          : [
              div()
                .pt(40)
                .text_size(13)
                .text_color(t.muted)
                .child(d ? "No open tickets." : "Loading tickets…"),
            ],
      );

    return watchEdge(v_flex().id("overview").size_full().bg(t.background))
      .on_size_change((size, cx) => {
        noteWindowHeight(size, BAR_H);
        if (Math.abs(size.width - this.width) >= 1) {
          this.width = size.width;
          cx.notify();
        }
      })
      .relative()
      .child(
        v_flex()
          .id("overview-scroll")
          .size_full()
          .items_center()
          .overflow_y_scrollbar()
          .child(body),
      );
  }
}
