// The "side" view: New tab, Asks, Tickets, the spaces with a status mark per tab, the update line,
// Flockbook (its own settings) and Settings.
import { div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { spaces, run, openOverlay, closeOverlay, props, shared, setShared } from "herdr";
import { KEY_SIDE_W } from "./resources.js";
import { openMenu, spaceItems } from "./menu.js";
import {
  needing,
  showAsks,
  showOverview,
  KEY_DETAIL,
  showSettings,
  shownScreen,
  icon,
  showSpace,
  toggleSidebar,
  sidebarShown,
  peekClosed,
  PEEK_W,
  PEEK_GAP,
  SPRING,
  tokens,
} from "./state.js";
import { statusMark, lightsRoom, BAR_H } from "./top.js";
import { updateLine } from "./settings.js";
import { updateSeen } from "./config.js";
import { dragger, dropPlace } from "./drag.js";
import {
  rows as ticketRows,
  data as ticketData,
  light,
  why,
  startData,
  openDetail,
  runLine,
} from "./bk/data.js";
import { lightMark, outline } from "./bk/ui.js";

const KEY_SPACES_OPEN = "bakers.side.spaces"; // the Spaces list shows (default: folded)
const KEY_OPEN_PROJECTS = "bakers.side.open"; // project ids unfolded in the Projects list (default: folded)

// The workspace being dragged up or down (drag.js): one at a time, so the docked and the floating
// sidebar draw from the same one.
const drag = dragger("y");

// Status marks for a space's tabs: all of them up to 5, else the first 3 and "+N".
/** @param {import("herdr").TabInfo[]} tabs */
export function tabMarks(tabs) {
  const live = tabs.filter((t) => t.status);
  if (live.length <= 5) return { shown: live, more: 0 };
  return { shown: live.slice(0, 3), more: live.length - 3 };
}

// Two letters for the monogram: the first letters of the first two words, else the first two letters.
/** @param {string | null | undefined} name */
export function monogram(name) {
  const words = String(name || "?")
    .split(/[\s\-_/.]+/)
    .filter(Boolean);
  const s = words.length >= 2 ? words[0][0] + words[1][0] : (words[0] || "?").slice(0, 2);
  return s.toUpperCase();
}

export class SideView {
  /** What updateLine copied (settings.js). @type {string | null | undefined} */
  copied;

  // `peek`: this copy is the panel that floats over the content (a popup opened at the left edge).
  /** @param {import("gpui-kit").Context} cx */
  constructor(cx) {
    this.peek = props()?.peek === true ? (props().overlay ?? null) : null;
    this.floating = props()?.peek === true;
    // Slide in: the first frame left of its spot, then a spring to it.
    this.slid = !this.floating;
    if (!this.slid)
      cx?.timer?.after?.(16, (cx2) => {
        this.slid = true;
        cx2?.notify?.();
      });
    if (cx) startData(cx);
  }

  // Projects -> every open ticket on my conductors, in Flockbook's workspace style: one row per project
  // (a status mark per ticket with a run or a wait, the ticket count), its tickets folded under it, two
  // lines each: title and light, then the identifier with the Ticket and Run buttons.
  /** @param {import("./types.js").Theme} t @param {(e: unknown, cx: import("gpui-kit").Context) => void} stop */
  projects(t, stop) {
    const all = ticketRows({ project: null });
    /** @type {Map<string | null, { id: string | null, name: string, rows: import("./types.js").Row[] }>} */
    const by = new Map();
    for (const r of all) {
      const g = by.get(r.project.id) ?? { id: r.project.id, name: r.project.name, rows: [] };
      g.rows.push(r);
      by.set(r.project.id, g);
    }
    const open = new Set(/** @type {(string | null)[]} */ (shared(KEY_OPEN_PROJECTS) ?? []));
    const d = /** @type {import("./types.js").Detail | null | undefined} */ (shared(KEY_DETAIL));
    const groups = [...by.values()].sort((a, b) => a.name.localeCompare(b.name));
    if (!groups.length)
      return [
        div()
          .px(10)
          .py(6)
          .text_size(12)
          .text_color(t.dim)
          .child(ticketData() ? "No open tickets on your conductors." : "Loading tickets…"),
      ];
    return groups.flatMap((g, gi) => {
      const isOpen = open.has(g.id);
      const live = g.rows.filter((r) => r.run || r.terminal || r.cli || why(r));
      const marks = live.length <= 5 ? live : live.slice(0, 3);
      // Selected looks: the shown ticket's row, and its project's head only while folded (the row is hidden then).
      // Unfolded heads are not selected (they once took the selected background and lit up every open project).
      const holds = !isOpen && g.rows.some((r) => r.identifier === d?.identifier);
      const head = h_flex()
        .id(`proj-${g.id}`)
        .h(36)
        .px(10)
        .gap(10)
        .items_center()
        .rounded(8)
        .when(gi > 0, (el) => el.mt(6))
        .bg(holds ? t.selected : t.chrome)
        .hover((s) => s.bg(holds ? t.selected : t.hover))
        .on_mouse_down("left", stop)
        .on_click((_e, cx) => {
          const o = new Set(/** @type {(string | null)[]} */ (shared(KEY_OPEN_PROJECTS) ?? []));
          if (o.has(g.id)) o.delete(g.id);
          else o.add(g.id);
          setShared(KEY_OPEN_PROJECTS, [...o]);
          cx.notify();
        })
        .child(
          div()
            .size(22)
            .flex_none()
            .rounded(6)
            .flex()
            .items_center()
            .justify_center()
            .text_size(10.5)
            .font_semibold()
            .bg(t.raised)
            .border(1)
            .border_color(t.border)
            .text_color(t.muted)
            .child(monogram(g.name)),
        )
        .child(
          div()
            .flex_1()
            .min_w(0)
            .truncate()
            .text_size(13)
            .text_color(isOpen ? t.foreground : t.muted)
            .child(g.name),
        )
        .child(
          h_flex()
            .gap(4)
            .items_center()
            .flex_none()
            .children(marks.map((r) => lightMark(light(r), t)))
            .when(live.length > 5, (el) =>
              el.child(
                div()
                  .text_size(11)
                  .text_color(t.muted)
                  .child(`+${live.length - 3}`),
              ),
            )
            .child(div().pl(2).text_size(11).text_color(t.dim).child(String(g.rows.length))),
        );
      /** @param {import("./types.js").Row} r */
      const ticket = (r) => {
        const sel = d?.identifier === r.identifier;
        return v_flex()
          .id(`tk-${r.identifier}`)
          .pl(42)
          .pr(8)
          .py(5)
          .gap(3)
          .rounded(8)
          .when(sel, (el) => el.bg(t.selected))
          .hover((s) => s.bg(sel ? t.selected : t.hover))
          .on_mouse_down("left", stop)
          .tooltip(
            `${r.identifier} · ${r.title}\n${why(r) ?? runLine(r)}${r.labels.length ? `\n${r.labels.join(", ")}` : ""}`,
          )
          .on_click(() => openDetail(r, "ticket"))
          .child(
            h_flex()
              .gap(8)
              .items_center()
              .child(
                div()
                  .flex_1()
                  .min_w(0)
                  .truncate()
                  .text_size(12.5)
                  .text_color(sel || why(r) ? t.foreground : t.muted)
                  .child(r.title),
              )
              .child(lightMark(light(r), t)),
          )
          .child(
            h_flex()
              .gap(5)
              .items_center()
              .child(
                div()
                  .flex_1()
                  .min_w(0)
                  .truncate()
                  .font_family("Menlo")
                  .text_size(10.5)
                  .text_color(t.dim)
                  .child(r.identifier),
              )
              .child(
                outline(`tkb-${r.identifier}`, "Ticket", t, () => openDetail(r, "ticket"), {
                  on: sel && /** @type {import("./types.js").Detail} */ (d).tab === "ticket",
                }),
              )
              .child(
                outline(`rnb-${r.identifier}`, "Run", t, () => openDetail(r, "run"), {
                  on: sel && /** @type {import("./types.js").Detail} */ (d).tab === "run",
                  off: !(r.run || r.terminal || r.cli),
                }),
              ),
          );
      };
      return [head, ...(isOpen ? g.rows.map(ticket) : [])];
    });
  }

  // The panel goes when the pointer leaves it.
  leave() {
    if (!this.floating) return;
    const id = props()?.overlay ?? this.peek;
    if (id) {
      closeOverlay(id);
      peekClosed(id);
    }
  }

  /** @param {import("gpui-kit").Context} _cx */
  close(_cx) {
    const id = props()?.overlay ?? this.peek;
    if (this.floating && id) peekClosed(id);
  }

  /** @param {import("gpui-kit").Context} _cx */
  render(_cx) {
    const t = tokens();
    /** @param {unknown} _e @param {import("gpui-kit").Context} cx */
    const stop = (_e, cx) => cx.stop_propagation();
    const screen = shownScreen();
    /** @param {string} id @param {string} iconName @param {string} label @param {() => unknown} action @param {import("gpui-kit").Element | null} [extra] @param {boolean} [on] */
    const row = (id, iconName, label, action, extra, on = false) =>
      h_flex()
        .id(id)
        .h(32)
        .px(10)
        .gap(10)
        .items_center()
        .rounded(8)
        .text_size(13)
        .text_color(t.foreground)
        .when(on, (el) => el.bg(t.selected))
        .hover((s) => s.bg(on ? t.selected : t.hover))
        .on_mouse_down("left", stop)
        .on_click(action)
        .child(
          h_flex()
            .w(22)
            .flex_none()
            .justify_center()
            .child(svg(icon(iconName)).size(15).text_color(t.muted)),
        )
        .child(div().flex_1().min_w(0).truncate().child(label))
        .when(Boolean(extra), (el) => el.child(/** @type {import("gpui-kit").Element} */ (extra)));

    const update = updateLine(t, this);
    // Drawn in the open sidebar (docked or floating): seen, so the top bar's dot goes (once per version).
    if (update && (this.floating || sidebarShown())) updateSeen();
    const waiting =
      needing().length +
      ticketRows({ project: null }).filter(
        (r) => (r.attention || r.cli?.status === "blocked") && r.terminal?.status !== "blocked",
      ).length;
    const badge = waiting
      ? div()
          .px(6)
          .h(18)
          .rounded(9)
          .flex()
          .items_center()
          .text_size(11)
          .font_semibold()
          .bg(t.blocked)
          .text_color(String(t.background).length > 7 ? "#0b0f14" : t.background)
          .child(String(waiting))
      : null;

    // Every row: 10 px in, a 22 px icon or monogram column, then the label, so the labels, the
    // "Workspaces" heading and the right edges (badge, marks, +) line up.
    const list = spaces();
    const dragging = drag.shown;
    const lineOn = dragging && dropPlace(list, dragging) >= 0 ? dragging.target : null;
    /** @param {import("herdr").SpaceInfo} s */
    const space = (s) => {
      const { shown, more } = tabMarks(s.tabs ?? []);
      const line = lineOn?.id === s.id ? lineOn : null;
      const lineAfter = /** @type {NonNullable<typeof line>} */ (line); // read where `line` is set
      return (
        h_flex()
          .id(`space-${s.id}`)
          .relative()
          .h(34)
          .px(10)
          .gap(9)
          .items_center()
          .rounded(7)
          .bg(s.active ? t.selected : t.chrome)
          .when(!dragging, (el) => el.hover((x) => x.bg(s.active ? t.selected : t.hover)))
          .when(dragging?.id === s.id, (el) => el.opacity(0.45))
          .on_mouse_down("left", (e, cx) => {
            cx.stop_propagation();
            drag.press(s.id, e);
          })
          .on_mouse_move((e, cx) => {
            if (drag.over(s.id, e)) cx.notify?.();
          })
          // The release after a drag is not a click.
          .on_click(() => {
            if (!drag.shown) showSpace(s.id);
          })
          .on_mouse_down("right", (e, cx) => {
            cx.stop_propagation();
            const was = drag.shown;
            drag.cancel(cx);
            if (was) return;
            openMenu(
              spaceItems(s),
              this.floating && e?.position ? { x: e.position.x, y: e.position.y } : "pointer",
            );
          })
          // The line in the 1 px gap between rows, above or below this one.
          .when(Boolean(line), (el) =>
            el.child(
              div()
                .id("space-drop-line")
                .absolute()
                .left(4)
                .right(4)
                .h(2)
                .rounded(1)
                .bg(t.accent)
                .when(lineAfter.after, (l) => l.bottom(-1.5))
                .when(!lineAfter.after, (l) => l.top(-1.5)),
            ),
          )
          .child(
            div()
              .size(22)
              .flex_none()
              .rounded(6)
              .flex()
              .items_center()
              .justify_center()
              .text_size(10.5)
              .font_semibold()
              .bg(t.raised)
              .border(1)
              .border_color(t.border)
              .text_color(t.muted)
              .child(monogram(s.name)),
          )
          .child(
            div()
              .flex_1()
              .min_w(0)
              .truncate()
              .text_size(13)
              .text_color(s.active ? t.foreground : t.muted)
              .child(s.name),
          )
          .child(
            h_flex()
              .gap(4)
              .items_center()
              .flex_none()
              .children(
                shown.map((tab) => statusMark(tab.status, t) ?? div().size(6).rounded(3).bg(t.dim)),
              )
              .when(more > 0, (el) =>
                el.child(div().text_size(11).text_color(t.muted).child(`+${more}`)),
              ),
          )
      );
    };

    // The header: the sidebar button right of the window buttons, where the top bar has it while
    // the sidebar is hidden, so it does not jump when the sidebar opens or closes.
    // Floating, the panel starts PEEK_GAP in from the window plus its 1 px border, so the header is
    // that much shorter and less indented: the button stays on the same spot on screen.
    const inset = this.floating ? PEEK_GAP + 1 : 0;
    const indent = lightsRoom() - 8 - inset;
    const header = h_flex()
      .h(BAR_H - inset * 2)
      .flex_none()
      .pl(Math.max(0, indent))
      .when(indent < 0, (el) => el.ml(indent))
      .items_center()
      .child(
        div()
          .id("side-toggle")
          .size(28)
          .flex_none()
          .flex()
          .items_center()
          .justify_center()
          .rounded(14)
          .text_color(t.muted)
          .hover((s) => s.bg(t.hover).text_color(t.foreground))
          .on_mouse_down("left", stop)
          .on_click(() => toggleSidebar())
          .child(svg(icon("sidebar")).size(16)),
      );
    const root = v_flex()
      .id("side-root")
      .size_full()
      .px(10)
      .pb(10)
      .gap(3)
      .on_hover((h) => {
        if (!h) this.leave();
      });
    // Docked: its width, so the Resources window knows the whole window's (resources.js).
    if (!this.floating)
      root.on_size_change((size) => {
        const w = Math.round(size?.width ?? 0);
        if (w > 0 && shared(KEY_SIDE_W) !== w) setShared(KEY_SIDE_W, w);
      });
    // Floating: the panel draws its own surface, as Herdr draws no frame around it.
    if (this.floating)
      root
        .on_mouse_down("left", stop)
        .bg(t.chrome)
        .rounded(14)
        .border(1)
        .border_color(t.border)
        .shadow_lg()
        .relative()
        .left(this.slid ? 0 : -PEEK_W)
        .when(this.slid, (el) => el.spring("left", SPRING));
    return root
      .child(header)
      .child(
        row("side-new", "plus", "New tab", () =>
          openOverlay({ mod: "new-menu", kind: "popup", width: 250, height: 512 }),
        ),
      )
      .child(
        row(
          "side-asks",
          "message",
          "Asks",
          () => showAsks(),
          badge,
          screen === "asks" && !shared(KEY_DETAIL),
        ),
      )
      .child(
        row("side-overview", "grid", "Tickets", () => showOverview(), null, screen === "overview"),
      )
      .child(
        h_flex()
          .id("spaces-fold")
          .mt(20)
          .mb(4)
          .px(10)
          .h(24)
          .items_center()
          .rounded(6)
          .hover((x) => x.bg(t.hover))
          .on_mouse_down("left", stop)
          .on_click((_e, cx) => {
            setShared(KEY_SPACES_OPEN, !shared(KEY_SPACES_OPEN));
            cx.notify();
          })
          .child(
            div()
              .flex_1()
              .text_size(11.5)
              .font_semibold()
              .text_color(t.muted)
              .child(shared(KEY_SPACES_OPEN) ? "Spaces ▾" : `Spaces ▸  ${list.length}`),
          )
          .child(
            div()
              .id("space-new")
              .size(20)
              .rounded(5)
              .flex()
              .items_center()
              .justify_center()
              .text_color(t.muted)
              .hover((s) => s.bg(t.hover))
              .on_mouse_down("left", stop)
              .on_click(() => run("space.new"))
              .child(svg(icon("plus")).size(12)),
          ),
      )
      .when(shared(KEY_SPACES_OPEN) === true, (el) =>
        el.child(
          v_flex()
            .id("spaces")
            .max_h(220)
            .gap(1)
            .overflow_y_scrollbar()
            .when(Boolean(dragging), (x) => x.cursor_grabbing())
            .on_hover((inside, cx) => {
              if (!inside) drag.cancel(cx);
            })
            .on_mouse_down_out((_e, cx) => drag.cancel(cx))
            .on_mouse_up("left", (_e, cx) => {
              const d = drag.release(cx);
              const to = d ? dropPlace(list, d) : -1;
              if (to >= 0)
                run("space.move", {
                  id: /** @type {import("./drag.js").Drag} */ (d).id,
                  index: list[to].index,
                });
            })
            .children(list.map(space)),
        ),
      )
      .child(
        h_flex()
          .mt(20)
          .mb(6)
          .px(10)
          .items_center()
          .child(
            div().flex_1().text_size(11.5).font_semibold().text_color(t.muted).child("Projects"),
          ),
      )
      .child(
        v_flex()
          .id("projects")
          .flex_1()
          .min_h(0)
          .gap(2)
          .overflow_y_scrollbar()
          .children(this.projects(t, stop)),
      )
      .when(Boolean(update), (el) =>
        el.child(
          div()
            .pb(4)
            .child(/** @type {import("gpui-kit").Element} */ (update)),
        ),
      )
      .child(row("side-flockbook", "sliders", "Bakers settings", () => showSettings(), null, false))
      .child(row("side-settings", "gear", "Settings", () => run("app.settings")));
  }
}
