// shell/view/side: the Bakery's sidebar (route shell.side; with props peek, the panel that floats over the content):
// New tab, the side.item contributions (Asks, Tickets), the Workspaces list, the side.section contributions (the
// Projects), the update line, Bakery (its own settings) and Settings.
import { div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { spaces, run, openOverlay, closeOverlay, props, shared, setShared } from "herdr";
import { all } from "../../core/registry.js";
import { flockIcon, tokens } from "../../ui/theme.js";
import { SPRING } from "../../ui/motion.js";
import { sideRow } from "../../ui/components/side-row.js";
import {
  BAR_H,
  KEY_SIDE_W,
  openMenu,
  showSettings,
  showSpace,
  toggleSidebar,
  sidebarShown,
  peekClosed,
  PEEK_W,
  PEEK_GAP,
} from "../state.js";
import { updateSeen } from "../store.js";
import { dragger, dropPlace } from "../drag.js";
import { monogram, tabMarks } from "../presenter/side.js";
import { spaceItems } from "./menu.js";
import { statusMark, lightsRoom } from "./top.js";
import { updateLine } from "./settings.js";
import { draw, launch, settle, stop as stopViews } from "./contributions.js";

const KEY_SPACES_OPEN = "bakers.side.spaces"; // the Spaces list shows (default: folded)

// The workspace being dragged up or down (drag.js): one at a time, so the docked and the floating
// sidebar draw from the same one.
const drag = dragger("y");

export class SideView {
  /** What updateLine copied (settings.js). @type {string | null | undefined} */
  copied;

  /** @type {any[]} one view per side.item, made once */
  items = [];
  /** @type {any[]} one view per side.section, made once */
  sections = [];

  // `peek`: this copy is the panel that floats over the content (a popup opened at the left edge).
  /** @param {import("gpui-shell").Props | undefined} _props @param {import("gpui-kit").AsyncContext} cx */
  init(_props, cx) {
    this.peek = props()?.peek === true ? (props().overlay ?? null) : null;
    this.floating = props()?.peek === true;
    // Slide in: the first frame left of its spot, then a spring to it.
    this.slid = !this.floating;
    if (!this.slid)
      cx?.timer?.after?.(16, (cx2) => {
        this.slid = true;
        cx2?.notify?.();
      });
    const items = all("side.item")
      .map((c) => launch(c.route, cx))
      .filter((s) => s !== null);
    const sections = all("side.section")
      .map((c) => launch(c.route, cx))
      .filter((s) => s !== null);
    this.items = items.map((s) => s.c);
    this.sections = sections.map((s) => s.c);
    settle([...items, ...sections], cx);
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

  /** @param {import("gpui-kit").AsyncContext} cx */
  async close(cx) {
    const id = props()?.overlay ?? this.peek;
    if (this.floating && id) peekClosed(id);
    await stopViews([...this.items, ...this.sections], cx);
  }

  /** @param {import("gpui-kit").Context} cx */
  render(cx) {
    const t = tokens();
    /** @param {unknown} _e @param {import("gpui-kit").Context} cx */
    const stop = (_e, cx) => cx.stop_propagation();
    /** The sidebar's row (ui/components/side-row.js). @param {string} id @param {string} iconName @param {string} label @param {() => unknown} action @param {import("gpui-kit").Element | null} [extra] @param {boolean} [on] */
    const row = (id, iconName, label, action, extra, on = false) =>
      sideRow(t, id, iconName, label, action, extra, on);

    const update = updateLine(t, this);
    // Drawn in the open sidebar (docked or floating): seen, so the top bar's dot goes (once per version).
    if (update && (this.floating || sidebarShown())) updateSeen();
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
          .child(svg(flockIcon("sidebar")).size(16)),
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
    // After New tab the side.item contributions (Asks, Tickets); after the Spaces the side.section ones (Projects).
    return root
      .child(header)
      .child(
        row("side-new", "plus", "New tab", () =>
          openOverlay({ mod: "new-menu", kind: "popup", width: 250, height: 512 }),
        ),
      )
      .children(this.items.flatMap((c) => draw(c, cx)))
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
              .child(svg(flockIcon("plus")).size(12)),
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
                  id: /** @type {import("../drag.js").Drag} */ (d).id,
                  index: list[to].index,
                });
            })
            .children(list.map(space)),
        ),
      )
      .children(this.sections.flatMap((c) => draw(c, cx)))
      .when(Boolean(update), (el) =>
        el.child(
          div()
            .pb(4)
            .child(/** @type {import("gpui-kit").Element} */ (update)),
        ),
      )
      .child(row("side-bakery", "sliders", "Bakery settings", () => showSettings(), null, false))
      .child(row("side-settings", "gear", "Settings", () => run("app.settings")));
  }
}
