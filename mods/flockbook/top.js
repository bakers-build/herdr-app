// The "top" view: the sidebar button, a capsule with one tab per tab of the shown space, a capsule
// with "+" and the terminal button.
import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import {
  layout,
  window,
  settings,
  openOverlay,
  run,
  setAgentOrder,
  nextCommand,
  shared,
  setShared,
} from "herdr";
import { openMenu, tabItems } from "./menu.js";
import { togglePalette, openPalette, closePalette } from "./palette.js";
import { canSwitchView, setTabView, tokens } from "./state.js";
import {
  spaceAgents,
  spaceTabs,
  activeTab,
  currentTerminal,
  tabLabel,
  screenFor,
  showTab,
  closeTab,
  openTerminal,
  showAsks,
  icon,
  tabAgents,
  SPIN_MS,
  FADE,
  sidebarShown,
  toggleSidebar,
  loadSidebar,
  showScreen,
  showOverview,
  showSettings,
  watchEdge,
} from "./state.js";
// What the Asks panel lists: blocked agents and tickets that wait (not counted twice).
import { loadConfig, pollUpdate, updateDot, stepTextSize } from "./config.js";
import { dragger, dropPlace } from "./drag.js";
import { toggleResources, pollResources, KEY_ON, KEY_WIN_W } from "./resources.js";

// The status mark at the start of a tab: a spinner while working, a check when done, a dot when it
// waits for you, an empty ring otherwise (idle, or no agent).
/** @param {string | null | undefined} status @param {import("./types.js").Theme} t */
export function statusMark(status, t) {
  if (status === "working")
    return svg(icon("spinner")).size(13).flex_none().text_color(t.working).spin(SPIN_MS);
  if (status === "done") return svg(icon("check")).size(13).flex_none().text_color(t.done);
  if (status === "blocked") return div().size(9).m(2).flex_none().rounded(5).bg(t.blocked);
  return div().size(12).m(0.5).flex_none().rounded(6).border(1.3).border_color(t.dim);
}

const SYNC_MS = 300;

// Room left of the bar for the macOS window buttons (no title bar), else a plain margin.
export function lightsRoom() {
  const root = /** @type {{ traffic_lights?: number[] } | null | undefined} */ (layout()),
    w = window();
  return w?.platform === "macos" && w.titlebar === "none" && !w.fullscreen && root?.traffic_lights
    ? (root.traffic_lights[0] + 60) / /** @type {number} */ (settings().zoom ?? 1)
    : 12;
}

export const BAR_H = 56;

// The tab being dragged (drag.js): one at a time, so every copy of the bar draws from it.
const drag = dragger("x");
export { dropPlace };

const KEY_CMD = "flockbook.command"; // the last key command and when, so two copies don't both act

// Keys bound to "flockbook.<command>" in keys.json.
/** @param {string} c */
export function command(c) {
  const tabs = spaceTabs(),
    tab = activeTab(),
    i = tabs.findIndex((x) => x.id === tab?.id);
  // ⌃`: flips Chat and Terminal (as ⌘K's "Show as terminal") where a tab has one agent, else the agent's terminal window.
  if (c === "terminal") {
    const tab = /** @type {import("herdr").TabInfo} */ (activeTab());
    if (canSwitchView(tab)) return setTabView(tab, screenFor(tab) === "tab" ? "chat" : "terminal");
    return openTerminal(currentTerminal());
  }
  // cmd-K: the palette (palette.js), or closes it. Any other key command (⌘⇧T to the Tickets…) takes its place.
  if (c === "actions") return togglePalette();
  // ⌘⇧I, ⌘⇧O, ⌘⇧N: the palette on Needs you, the ticket search, a new ticket ("pal:needs").
  if (String(c).startsWith("pal:")) return openPalette(String(c).slice(4));
  closePalette();
  // "open:HERDRAPP-41" (herdr-app do flockbook.open:HERDRAPP-41): open a ticket as a click would.
  if (String(c).startsWith("open:")) return setShared("bakers.open.request", String(c).slice(5));
  if (c === "asks" || c === "needs") return showAsks();
  if (c === "sidebar") return toggleSidebar();
  if (c === "overview") return showOverview();
  if (c === "settings") return showSettings();
  if (c === "resources") return shared(KEY_ON) === true ? toggleResources() : null;
  if (c === "text-smaller" || c === "text-larger" || c === "text-default") return stepTextSize(c);
  if ((c === "move-left" || c === "move-right") && i >= 0) {
    const to = i + (c === "move-left" ? -1 : 1);
    if (to >= 0 && to < tabs.length)
      run("tab.move", {
        id: /** @type {import("herdr").TabInfo} */ (tab).id,
        index: tabs[to].index,
      });
  }
}

// Each screen (chat, Overview) and the top bar run this work: the screen sync, the saved sidebar state; the key
// commands only where `commands` (the top bar, always in the layout). Every copy got each key: a toggle (⌃`, cmd-K)
// ran in two copies, one late, past KEY_CMD's window, and flipped back (2026-12-01). KEY_CMD stays for a copy that
// starts twice.
/** @typedef {{ seen?: string | null }} Owner */
/** @param {import("gpui-kit").Context | null | undefined} cx @param {Owner} owner @param {boolean} [commands] */
export function startTop(cx, owner, commands = true) {
  owner.seen = undefined;
  cx?.timer?.every(SYNC_MS, () => syncScreen(owner));
  if (commands)
    cx?.spawn?.(async (cx) => {
      for (;;) {
        const c = await nextCommand();
        const last = /** @type {{ c: string, at: number } | undefined} */ (shared(KEY_CMD)),
          at = Date.now();
        if (last && last.c === c && at - last.at < 150) continue;
        setShared(KEY_CMD, { c, at });
        command(c);
        cx.notify();
      }
    });
  cx?.spawn?.(async (cx) => {
    await loadSidebar();
    cx.notify();
  });
  // The settings file, read again each minute (someone may edit it), and the update check (pollUpdate
  // asks the helper at most once an hour).
  /** @param {import("gpui-kit").AsyncContext} cx */
  const settings = async (cx) => {
    await loadConfig();
    await pollUpdate();
    cx.notify();
  };
  cx?.spawn?.(settings);
  cx?.timer?.every(60_000, (cx) => cx.spawn(settings));
  // The Resources badge: asked at most every few seconds over all copies (resources.js).
  cx?.spawn?.((cx) => pollResources(cx));
  cx?.timer?.every(SYNC_MS * 10, (cx) => cx.spawn((cx) => pollResources(cx)));
}

// Keeps the screen right for the shown tab: the chat for an agent, the tab's terminals for a
// shell. It acts only when the tab changes or an agent starts or stops in it, so a choice
// made by hand (Needs you, the tab's terminals) stays until then.
/** @param {Owner} owner */
export function syncScreen(owner) {
  const tab = activeTab();
  const now = tab ? `${tab.id}:${screenFor(tab)}` : null;
  if (now === owner.seen) return;
  owner.seen = now;
  if (!tab) return;
  // layout() is the file, not the live tree, so the shown screen is unknown: select it outright.
  showScreen(screenFor(tab));
}

// The bar: the sidebar button, the tab capsule, the tools capsule. `over`: drawn over a screen's
// content, so only the capsules and buttons have a background and the rest shows what scrolls
// under it.
/** @param {import("./types.js").Theme} t @param {boolean} [over] */
export function topBar(t, over = false) {
  setAgentOrder(spaceAgents().map((a) => a.address));
  const tabs = spaceTabs();
  const cur = currentTerminal();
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
        svg(icon("plus")).size(15),
        () => openOverlay({ mod: "new-menu", kind: "popup", width: 250, height: 512 }),
        30,
        "New tab (⌘T)",
      ),
    )
    .when(Boolean(cur), (el) =>
      el.child(
        button(
          "terminal",
          svg(icon("terminal")).size(16),
          () => openTerminal(cur),
          30,
          "Agent's terminal in a window",
        ),
      ),
    )

    // bakers: the ticket switcher (Ctrl+Tab). The Asks are in the sidebar.
    .child(
      button(
        "bk-tickets",
        svg(icon("grid")).size(15),
        () => run("mod.open", { name: "bakers-switcher" }),
        30,
        "Tickets (⌃Tab, ⌘⇧K)",
      ),
    );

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
            svg(icon("sidebar")).size(16),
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

// Puts the bar over a screen's content (absolute, at the top).
/** @param {import("./types.js").Theme} t */
export const overBar = (t) =>
  div().id("over-bar").absolute().top(0).left(0).right(0).h(BAR_H).child(topBar(t, true));

export class TopView {
  /** @type {string | null | undefined} */
  seen;

  /** @param {import("gpui-kit").Context} cx */
  constructor(cx) {
    startTop(cx, this);
  }
  sync() {
    syncScreen(this);
  }
  /** @param {string} c */
  command(c) {
    command(c);
  }
  /** @param {import("gpui-kit").Context} _cx */
  render(_cx) {
    return topBar(tokens());
  }
}
