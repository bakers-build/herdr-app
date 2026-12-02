// shell/view/top: the Bakery's top bar (route shell.top): the sidebar button, a capsule with one tab per tab of the
// shown space, a capsule with "+" and the top.tool contributions (the terminal and Tickets buttons). It is the
// runtime owner: its init starts the Bakery's tasks and key commands (state.js startBakery).
import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import {
  layout,
  window,
  settings,
  openOverlay,
  run,
  setAgentOrder,
  shared,
  setShared,
} from "herdr";
import { all } from "../../core/registry.js";
import { flockIcon, tokens } from "../../ui/theme.js";
import { SPIN_MS, FADE } from "../../ui/motion.js";
import { tabItems } from "./menu.js";
import {
  BAR_H,
  KEY_WIN_W,
  openMenu,
  spaceAgents,
  spaceTabs,
  tabLabel,
  showTab,
  closeTab,
  tabAgents,
  sidebarShown,
  toggleSidebar,
  watchEdge,
  startBakery,
} from "../state.js";
import { updateDot } from "../store.js";
import { dragger, dropPlace } from "../drag.js";
import { draw, launch, settle, stop as stopViews } from "./contributions.js";

// The status mark at the start of a tab: a spinner while working, a check when done, a dot when it
// waits for you, an empty ring otherwise (idle, or no agent).
/** @param {string | null | undefined} status @param {import("../../ui/theme.js").Theme} t */
export function statusMark(status, t) {
  if (status === "working")
    return svg(flockIcon("spinner")).size(13).flex_none().text_color(t.working).spin(SPIN_MS);
  if (status === "done") return svg(flockIcon("check")).size(13).flex_none().text_color(t.done);
  if (status === "blocked") return div().size(9).m(2).flex_none().rounded(5).bg(t.blocked);
  return div().size(12).m(0.5).flex_none().rounded(6).border(1.3).border_color(t.dim);
}

// Room left of the bar for the macOS window buttons (no title bar), else a plain margin.
export function lightsRoom() {
  const root = /** @type {{ traffic_lights?: number[] } | null | undefined} */ (layout()),
    w = window();
  return w?.platform === "macos" && w.titlebar === "none" && !w.fullscreen && root?.traffic_lights
    ? (root.traffic_lights[0] + 60) / /** @type {number} */ (settings().zoom ?? 1)
    : 12;
}

// The tab being dragged (drag.js): one at a time, so every copy of the bar draws from it.
const drag = dragger("x");

// The bar: the sidebar button, the tab capsule, the tools capsule. `over`: drawn over a screen's
// content, so only the capsules and buttons have a background and the rest shows what scrolls
// under it. `contributed`: what the top.tool contributions draw.
/** @param {import("../../ui/theme.js").Theme} t @param {boolean} [over] @param {import("gpui-kit").Element[]} [contributed] */
export function topBar(t, over = false, contributed = []) {
  setAgentOrder(spaceAgents().map((a) => a.address));
  const tabs = spaceTabs();
  const side = sidebarShown();
  // While the sidebar is hidden, the sidebar button sits right of the window buttons; while it
  // shows, the button is in the sidebar (side.js) and the bar starts at its edge.
  const left = side ? 12 : lightsRoom();
  /** @param {unknown} _e @param {import("gpui-kit").Context} cx */
  const stop = (_e, cx) => cx.stop_propagation();
  /** @param {string} id @param {import("gpui-kit").Element} child @param {() => unknown} action @param {number} [size] @param {string | null} [tip] */
  const button = (id, child, action, size = 28, tip = null) =>
    div()
      .id(id)
      .when(Boolean(tip), (el) => el.tooltip(/** @type {string} */ (tip)))
      .size(size)
      .flex_none()
      .flex()
      .items_center()
      .justify_center()
      .rounded(size / 2)
      .text_color(t.muted)
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_mouse_down("left", stop)
      .on_click(action)
      .child(child);
  /** @param {string} id */
  const capsule = (id) => h_flex().id(id).h(38).px(4).gap(2).items_center().flex_none();

  const dragging = drag.shown;
  const lineOn = dragging && dropPlace(tabs, dragging) >= 0 ? dragging.target : null;

  /** @param {import("herdr").TabInfo} tab */
  const pill = (tab) => {
    const on = tab.active;
    const line = lineOn?.id === tab.id ? lineOn : null;
    const lineAfter = /** @type {NonNullable<typeof line>} */ (line); // read where `line` is set
    return (
      h_flex()
        .id(`tab-${tab.id}`)
        .relative()
        .h(30)
        .pl(13)
        .pr(on ? 6 : 14)
        .gap(8)
        .items_center()
        .flex_none()
        .rounded(15)
        .text_size(13)
        .text_color(on ? t.foreground : t.muted)
        // The selected fill fades in and out instead of jumping between tabs.
        .child(
          div()
            .id(`fill-${tab.id}`)
            .absolute()
            .inset_0()
            .rounded(15)
            .bg(t.selected)
            .opacity(on ? 1 : 0)
            .transition("opacity", FADE),
        )
        .when(on, (el) => el.font_weight(600))
        .when(!on, (el) => el.hover((s) => s.bg(t.hover).text_color(t.foreground)))
        .when(dragging?.id === tab.id, (el) => el.opacity(0.45))
        .on_mouse_down("left", (e, cx) => {
          cx.stop_propagation?.();
          drag.press(tab.id, e);
        })
        .on_mouse_move((e, cx) => {
          if (drag.over(tab.id, e)) cx.notify?.();
        })
        // The release after a drag is not a click.
        .on_click(() => {
          if (!drag.shown) showTab(tab);
        })
        .on_mouse_down("right", (_e, cx) => {
          cx.stop_propagation?.();
          const shown = drag.shown;
          drag.cancel(cx);
          if (shown) return;
          openMenu(tabItems(tab, { agent: tabAgents(tab.id)[0] ?? null, list: tabs }));
        })
        .when(Boolean(line), (el) =>
          el.child(
            div()
              .id("drop-line")
              .absolute()
              .top(2)
              .bottom(2)
              .w(3)
              .rounded(2)
              .bg(t.accent)
              .when(lineAfter.after, (l) => l.right(-3.5))
              .when(!lineAfter.after, (l) => l.left(-3.5)),
          ),
        )
        .child(statusMark(tab.status, t))
        .child(div().max_w(170).truncate().child(tabLabel(tab)))
        .when(on, (el) =>
          el.child(
            div()
              .id(`close-${tab.id}`)
              .size(18)
              .flex_none()
              .flex()
              .items_center()
              .justify_center()
              .rounded(9)
              .text_size(15)
              .text_color(t.muted)
              .hover((s) => s.bg(t.hover).text_color(t.foreground))
              .on_mouse_down("left", stop)
              .on_click((_e, cx) => {
                cx.stop_propagation();
                closeTab(tab.id);
              })
              .child("×"),
          ),
        )
    );
  };

  const strip = capsule("tabs")
    .min_w(0)
    .flex_shrink(1)
    .on_hover((inside, cx) => {
      if (!inside) drag.cancel(cx);
    })
    .on_mouse_down_out((_e, cx) => drag.cancel(cx))
    // On the whole capsule, not the pills' row: a release on its padding ends the press too.
    .on_mouse_up("left", (_e, cx) => {
      const d = drag.release(cx);
      if (!d) return;
      const to = dropPlace(tabs, d);
      if (to >= 0) run("tab.move", { id: d.id, index: tabs[to].index });
    })
    .child(
      tabs.length
        ? h_flex()
            .id("tab-scroll")
            .min_w(0)
            .gap(4)
            .items_center()
            .overflow_x_scroll()
            .when(Boolean(dragging), (el) => el.cursor_grabbing())
            .children(tabs.map(pill))
        : div().px(12).text_size(12.5).text_color(t.muted).child("No tabs in this space"),
    );
  const tools = capsule("tools")
    .px(5)
    .gap(4)
    .child(
      button(
        "new",
        svg(flockIcon("plus")).size(15),
        () => openOverlay({ mod: "new-menu", kind: "popup", width: 250, height: 512 }),
        30,
        "New tab (⌘T)",
      ),
    )
    // The terminal and Tickets buttons, and any other top.tool, after "+".
    .children(contributed);

  // The right padding matches the left, so the capsules stay centred. The sidebar button gets a
  // round backing when drawn over content, like the capsules.
  return (
    watchEdge(h_flex().id("top-root").w_full().h(BAR_H).min_w(0))
      // The window's width, for where the Resources window opens (window() has no size).
      .on_size_change((size) => {
        const w = Math.round(size?.width ?? 0);
        if (w > 0 && shared(KEY_WIN_W) !== w) setShared(KEY_WIN_W, w);
      })
      .pl(left)
      .pr(left + (side ? 0 : 36))
      .gap(8)
      .items_center()
      .when(!over, (el) => el.bg(t.background))
      // A newer Flockbook while the sidebar is hidden: a small dot on its button, until it opens or Not now.
      .when(!side, (el) =>
        el.child(
          button(
            "sidebar",
            svg(flockIcon("sidebar")).size(16),
            () => toggleSidebar(),
            28,
            "Sidebar (⌘B)",
          )
            .relative()
            .when(updateDot(), (b) =>
              b.child(
                div().id("update-dot").absolute().top(4).right(4).size(7).rounded(4).bg(t.accent),
              ),
            )
            .when(over, (b) => b.bg(t.chrome).border(1).border_color(t.border)),
        ),
      )
      .child(
        h_flex()
          .flex_1()
          .min_w(0)
          .justify_center()
          .child(
            h_flex()
              .id("top-capsule")
              .h(38)
              .px(2)
              .gap(4)
              .items_center()
              .min_w(0)
              .rounded(19)
              .bg(t.chrome)
              .border(1)
              .border_color(t.border)
              .shadow_sm()
              .child(strip)
              .child(tools),
          ),
      )
  );
}

export class TopView {
  /** @type {string | null | undefined} */
  seen;
  /** @type {any[]} one view per top.tool, made once */
  tools = [];

  /** @param {import("gpui-shell").Props | undefined} _props @param {import("gpui-kit").AsyncContext} cx */
  init(_props, cx) {
    const started = all("top.tool")
      .map((tool) => launch(tool.route, cx))
      .filter((s) => s !== null);
    this.tools = started.map((s) => s.c);
    settle(started, cx);
    startBakery(cx, this, true);
  }

  /** @param {import("gpui-kit").Context} cx */
  render(cx) {
    return topBar(
      tokens(),
      false,
      this.tools.flatMap((c) => draw(c, cx)),
    );
  }

  /** @param {import("gpui-kit").AsyncContext} cx */
  async close(cx) {
    await stopViews(this.tools, cx);
  }
}
