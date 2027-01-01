// shell/view/tabs: the bakers tab bar (view "tabs" in the layout's tabs block). Copied from Herdr's `tabs` mod, herdrdev/herdr-app v0.1.15
// defaults/mods/tabs/main.js (Apache-2.0); the panel memory per space, drag to move,
// rename on double-click, the tab menu and the window buttons are Herdr's.
// What differs, as drawn in the wireframe frames R2-4 and R2-3:
// - tabs have a 1 px border (foreground on the active tab, which is also semibold), and all sizes,
//   text and corners are bakers' own (ui/theme.js);
// - every tab is offered to every `tabs.decorate` contribution (a plain tab with kind
//   null): a label and a 6 px dot in a theme color, drawn here; keyed tabs show no program icon
//   and do not rename on double-click;
// - before Herdr's tabs stand those of the open projects and tickets (core/opened.js), each with a
//   close control, the preview dashed; while one is in front no tab of Herdr's is drawn as active, the
//   wheel changes none, and the panel is not Herdr's: syncPanel waits;
// - the panel buttons are the `tabs.panel` contributions that are enabled, as text; they follow a
//   terminal's folder, so they show only while a space's terminals are in front.
// The window button icons are Herdr's own, mods/tabs/win-*.svg, shipped with every install.
import { div, svg, image } from "gpui-kit";
import { h_flex, ScrollHandle } from "gpui-base";
import { spaces, run, openOverlay, window, layout, settings, shared } from "herdr";
import { isDetail, showTerminals } from "../../core/front.js";
import { hidePanel, showPanel } from "../../core/herdr.js";
import { closeObject, openTabs, showObject } from "../../core/opened.js";
import { all } from "../../core/registry.js";
import { parseName, plainName, programOf } from "../../core/tabs.js";
import { space as gaps, radius, row, strong, tokens, type } from "../../ui/theme.js";

/** @param {any} node @param {string} id @returns {any} */
function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

const storage = {
  /** @param {string} key */
  get(key) {
    try {
      return localStorage.getItem(key) ?? null;
    } catch {
      return null;
    }
  },
  /** @param {string} key @param {string} value */
  set(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {
      // per-copy memory only
    }
  },
};

export default class BakersTabs {
  /** @type {number | null} the tab a drag started on */
  pressed = null;
  /** @type {import("gpui-base").ScrollHandle} init makes it */
  scroll = /** @type {any} */ (null);
  /** @type {Record<string, string | null>} the open panel per space */
  panels = {};
  /** @type {string | null | undefined} the space last synced; undefined before the first, null while
   *  an open object has the panel: its space's panel comes back after it */
  space = undefined;
  /** @type {{ want: string | null, until: number } | null} a panel switch on its way */
  pending = null;
  /** @type {string | undefined} */
  selected = undefined;
  /** @type {number | undefined} */
  selectedIndex = undefined;

  init() {
    this.pressed = null;
    this.scroll = ScrollHandle.new();
    this.panels = JSON.parse(storage.get("panels") ?? "{}");
  }

  /** @param {string} space @param {string | null} panel */
  remember(space, panel) {
    this.panels[space] = panel;
    storage.set("panels", JSON.stringify(this.panels));
  }

  /** The button of a panel. @param {string | undefined} space @param {string} id @param {boolean} on */
  togglePanel(space, id, on) {
    if (on) return hidePanel();
    if (space) this.remember(space, id);
    showPanel(id);
  }

  // The side panel is remembered per space (Herdr's tabs mod).
  /** @param {any} space @param {any} panel @param {any} body @param {(string | null)[]} enabled */
  syncPanel(space, panel, body, enabled) {
    if (isDetail()) {
      this.space = null;
      this.pending = null;
      return;
    }
    if (!space || !panel) return;
    const now = panel.hidden ? null : (body?.active ?? null);
    if (space.id !== this.space) {
      const first = this.space === undefined;
      this.space = space.id;
      this.pending = null;
      if (!(first && !(space.id in this.panels))) {
        const stored = this.panels[space.id] ?? null,
          want = enabled.includes(stored) ? stored : null;
        if (want !== now) {
          this.pending = { want, until: Date.now() + 1000 };
          if (want) showPanel(want);
          else hidePanel();
          return;
        }
      }
    }
    if (this.pending) {
      if (this.pending.want !== now && Date.now() < this.pending.until) return;
      this.pending = null;
    }
    if (this.panels[space.id] === now) return;
    this.remember(space.id, now);
  }

  render() {
    const t = tokens();
    const space = spaces().find((p) => p.active);
    const shown = space?.tabs ?? [];
    const objects = openTabs();
    const detail = isDetail();
    // Among all entries of the bar: the objects, then Herdr's tabs.
    const at = detail ? objects.findIndex((o) => o.front) : shown.findIndex((tab) => tab.active);
    const active = detail || at < 0 ? at : objects.length + at;
    const object = objects[active];
    const selected = object ? `${object.kind}-${object.id}` : detail ? undefined : shown[at]?.id;
    if (selected !== this.selected || active !== this.selectedIndex) {
      this.selected = selected;
      this.selectedIndex = active;
      if (active >= 0) this.scroll.scroll_to_item(active);
    }
    // An entry up to the active one that gets wider moves it.
    const follow = (/** @type {import("gpui-kit").NativeElement} */ el) =>
      el.on_size_change((_size, cx) => {
        this.scroll.scroll_to_item(active);
        cx.notify();
      });
    const stop = (/** @type {unknown} */ _e, /** @type {import("gpui-kit").Context} */ cx) =>
      cx.stop_propagation();
    /** @param {string} id @param {any} label @param {(e: any, cx: import("gpui-kit").Context) => void} action */
    const button = (id, label, action) =>
      div()
        .id(id)
        .size(row.item)
        .flex_none()
        .flex()
        .items_center()
        .justify_center()
        .rounded(radius.sm)
        .map(type.body)
        .text_color(t.muted)
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .on_mouse_down("left", stop)
        .on_click(action)
        .child(label);
    /** @param {import("herdr").TabInfo} c @param {number} i */
    const item = (c, i) => {
      const parsed = parseName(c.name);
      const keyed = Boolean(parsed);
      const info = {
        kind: parsed ? parsed.kind : null,
        key: parsed ? parsed.key : null,
        rest: parsed ? parsed.rest : null,
      };
      // Every decorator sees every tab; the first label and the first dot, in registry order, win.
      const decorations = all("tabs.decorate").map((def) => def.decorate(c, info));
      const decoration = {
        label: decorations.find((d) => d?.label)?.label,
        dot: decorations.find((d) => d?.dot)?.dot,
      };
      const program = keyed ? null : programOf(c.id);
      const name = decoration?.label ?? plainName(c);
      const dot = decoration?.dot ?? null;
      const shows = c.active && !detail;
      return h_flex()
        .id(`tab-${c.id}`)
        .h(row.item)
        .px(gaps.inline)
        .gap(gaps.inline_xs)
        .rounded(radius.sm)
        .items_center()
        .flex_none()
        .map(type.label)
        .when(objects.length + i <= active, follow)
        .border(1)
        .border_color(shows ? t.foreground : t.border)
        .bg(t.surface)
        .text_color(shows ? t.foreground : t.muted)
        .when(shows, (el) => el.map(strong))
        .hover((s) => s.bg(t.hover))
        .on_mouse_down("left", (e, cx) => {
          cx.stop_propagation();
          this.pressed = i;
          if (e.click_count === 2 && !keyed) run("tab.rename", { id: c.id });
        })
        .on_mouse_up("left", () => {
          const from = this.pressed;
          this.pressed = null;
          if (from !== null && from !== i)
            run("tab.move", {
              id: shown[from].id,
              index: shown.findIndex((x) => x.id === c.id) + 1,
            });
          else {
            // Herdr tells no change when the active tab is selected again.
            if (detail) showTerminals();
            run("tab.select", { id: c.id });
          }
        })
        .on_mouse_down("right", (_e, cx) => {
          cx.stop_propagation();
          openOverlay({
            mod: "menu",
            kind: "popup",
            width: 200,
            props: { tab: "tab", target: { id: c.id, space: space?.id } },
          });
        })
        .when(Boolean(program?.icon), (el) =>
          el.child(
            program?.tint
              ? svg(program.icon ?? "")
                  .size(14)
                  .text_color(t.muted)
              : image(program?.icon ?? "").size(14),
          ),
        )
        .child(
          div()
            .max_w(220)
            .truncate()
            .child(c.zoomed ? `${name} Z` : name),
        )
        .when(c.status === "working", (el) =>
          el.child(
            svg("mods/workspace-chrome/spinner.svg")
              .size(12)
              .flex_none()
              .text_color(t.working)
              .spin(900),
          ),
        )
        .when(Boolean(dot), (el) =>
          el.child(div().id(`dot-${c.id}`).size(6).rounded_full().flex_none().bg(t[dot])),
        )
        .when(!dot && (c.status === "blocked" || c.status === "done"), (el) =>
          el.child(
            div()
              .size(6)
              .rounded_full()
              .bg(c.status === "done" ? t.done : t.blocked),
          ),
        );
    };
    const root = /** @type {any} */ (layout()),
      sidebar = find(root, "sidebar"),
      w = window();
    const lightsPadding =
      w?.platform === "macos" && w.titlebar === "none" && !w.fullscreen && root?.traffic_lights
        ? Math.max(
            gaps.inline,
            (root.traffic_lights[0] + 64) / Number(settings().zoom ?? 1) -
              (sidebar?.hidden ? 0 : (sidebar?.size?.px ?? 0)),
          )
        : gaps.inline;
    const panel = find(root, "panel"),
      body = find(root, "panel-body");
    const panels = all("tabs.panel").filter((def) => def.enabled?.() ?? true);
    // The ids Herdr's shared `workspace.panels` lists first, then the other enabled panels.
    const listed = /** @type {string[]} */ (shared("workspace.panels")) ?? ["files", "changes"];
    const ids = panels.map((def) => def.id);
    this.syncPanel(space, panel, body, [...listed, ...ids.filter((id) => !listed.includes(id))]);
    /** @param {string} id @param {string} label @param {boolean} bordered */
    const panelButton = (id, label, bordered) => {
      const on = Boolean(panel && !panel.hidden && body?.active === id);
      return h_flex()
        .id(`panel-${id}`)
        .h(row.item)
        .px(gaps.inline)
        .flex_none()
        .items_center()
        .rounded(radius.sm)
        .map(type.label)
        .when(bordered, (el) =>
          el
            .border(1)
            .border_color(on ? t.foreground : t.border)
            .bg(t.surface),
        )
        .when(!bordered && on, (el) => el.bg(t.selected))
        .text_color(on ? t.foreground : t.muted)
        .when(on, (el) => el.map(strong))
        .hover((s) => s.bg(t.hover))
        .on_mouse_down("left", stop)
        .on_click(() => this.togglePanel(space?.id, id, on))
        .child(label);
    };
    /** The tab of an open project or ticket. @param {ReturnType<typeof openTabs>[number]} o
     *  @param {number} i */
    const objectTab = (o, i) =>
      h_flex()
        .id(`object-${o.kind}-${o.id}`)
        .h(row.item)
        .pl(gaps.inline)
        .pr(gaps.inline_xs)
        .gap(gaps.inline_xs)
        .flex_none()
        .items_center()
        .rounded(radius.sm)
        .map(type.label)
        .when(i <= active, follow)
        .border(1)
        .border_color(o.front ? t.foreground : t.border)
        .bg(t.surface)
        .text_color(o.front ? t.foreground : t.muted)
        .when(o.front, (el) => el.map(strong))
        .when(o.preview, (el) => el.italic().border_dashed()) // not every font has an italic
        .hover((s) => s.bg(t.hover))
        .on_mouse_down("left", stop)
        .on_click(() => showObject(o.kind, o.id))
        .tooltip(o.label) // a long one is cut
        .child(div().max_w(200).truncate().child(o.label))
        .child(
          div()
            .id(`object-${o.kind}-${o.id}-close`)
            .size(18)
            .flex_none()
            .flex()
            .items_center()
            .justify_center()
            .rounded(radius.xs)
            .text_color(t.muted)
            .hover((s) => s.bg(t.selected).text_color(t.foreground))
            .tooltip("Close this tab; what runs goes on")
            .accessibility_label(`Close the tab ${o.label}`)
            .on_mouse_down("left", stop)
            .on_click((_e, cx) => {
              cx.stop_propagation(); // the tab's own click would show it
              closeObject(o.kind, o.id);
              cx.notify();
            })
            .child("×"),
        );
    return h_flex()
      .size_full()
      .h(row.bar)
      .min_w(0)
      .px(gaps.inline)
      .pl(lightsPadding)
      .gap(gaps.inline)
      .items_center()
      .bg(t.chrome)
      .border_b(1)
      .border_color(t.border)
      .on_mouse_up("left", () => {
        this.pressed = null;
      })
      .on_scroll_wheel((e) => {
        if (!detail && Math.abs(e.delta.y) >= 1) run(e.delta.y > 0 ? "tab.prev" : "tab.next");
      })

      .child(
        h_flex()
          .id("tab-scroll")
          .flex_1()
          .min_w(0)
          .h_full()
          .items_center()
          .gap(gaps.inline)
          .overflow_x_scrollbar()
          .track_scroll(this.scroll)
          .on_size_change((_size, cx) => {
            if (active >= 0) {
              this.scroll.scroll_to_item(active);
              cx.notify();
            }
          })
          .children(objects.map(objectTab))
          .children(shown.map(item))
          .child(
            button("tab-new", "+", () =>
              openOverlay({ mod: "new-menu", kind: "popup", width: 250, height: 512 }),
            ),
          ),
      )
      .children(
        detail || !space
          ? []
          : panels.map((def) => panelButton(def.id, def.label, Boolean(def.bordered))),
      )
      .when(Boolean(w?.buttons), (el) =>
        // window() is null without a window (herdr-app check); then w?.buttons is false.
        !w
          ? el
          : el
              .child(
                button(
                  "minimize",
                  w.platform === "windows" ? svg("mods/tabs/win-min.svg").size(16) : "−",
                  () => run("window.minimize"),
                ),
              )
              .child(
                button(
                  "maximize",
                  w.platform === "windows"
                    ? svg(`mods/tabs/${w.maximized ? "win-restore" : "win-max"}.svg`).size(16)
                    : "□",
                  () => run("window.maximize"),
                ),
              )
              .child(
                button(
                  "close-window",
                  w.platform === "windows"
                    ? svg("mods/tabs/win-close.svg").size(16)
                    : svg("mods/pane/close.svg").size(13),
                  () => run("window.close"),
                ),
              ),
      );
  }
}
