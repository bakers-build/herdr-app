// shell/view/tabs: the bakers tab bar (view "tabs" in the layout's tabs block). Copied from Herdr's `tabs` mod, herdrdev/herdr-app v0.1.15
// defaults/mods/tabs/main.js (Apache-2.0); the panel memory per space, drag to move,
// rename on double-click, the tab menu and the window buttons are Herdr's.
// What differs, as drawn in the wireframe frames R2-4 and R2-3:
// - tabs have a 1 px border (foreground on the active tab, which is also semibold), and all sizes,
//   text and corners are bakers' own (ui/theme.js);
// - every tab is offered to every `tabs.decorate` contribution (a plain tab with kind
//   null): a label and a 6 px dot in a theme color; keyed tabs show no program icon
//   and do not rename on double-click;
// - before Herdr's tabs stand those of the open projects and tickets (core/opened.js), each with a
//   close control, the preview dashed; while one is in front no tab of Herdr's is drawn as active, the
//   wheel changes none, and the panel is not Herdr's: syncPanel waits;
// - the panel buttons are the `tabs.panel` contributions that are enabled, as text; they follow a
//   terminal's folder, so they show only while a space's terminals are in front.
// components/tabs.js draws all of it.
import { ScrollHandle } from "gpui-base";
import { spaces, run, openOverlay, window, layout, settings, shared } from "herdr";
import { isDetail, showTerminals } from "../../core/front.js";
import { hidePanel, showPanel } from "../../core/herdr.js";
import { closeObject, openTabs, showObject } from "../../core/opened.js";
import { all } from "../../core/registry.js";
import { parseName, plainName, programOf } from "../../core/tabs.js";
import {
  barButton,
  objectTab,
  panelButton,
  tabBar,
  terminalTab,
  windowButtons,
} from "../components/tabs.js";

/** @typedef {import("herdr").TabInfo} TabInfo */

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

/** How a tab of Herdr's is drawn. Every decorator sees every tab; the first label and the first dot, in
 *  registry order, win. @param {TabInfo} c */
function decorated(c) {
  const parsed = parseName(c.name);
  const info = {
    kind: parsed ? parsed.kind : null,
    key: parsed ? parsed.key : null,
    rest: parsed ? parsed.rest : null,
  };
  const decorations = all("tabs.decorate").map((def) => def.decorate(c, info));
  const name = decorations.find((d) => d?.label)?.label ?? plainName(c);
  return {
    keyed: Boolean(parsed),
    label: c.zoomed ? `${name} Z` : name,
    dot: decorations.find((d) => d?.dot)?.dot ?? null,
    program: parsed ? null : programOf(c.id),
  };
}

/** How far macOS' window lights reach into the bar, which begins where the sidebar ends; null without them.
 *  @param {any} root the layout @param {ReturnType<typeof window>} w */
function lightsIn(root, w) {
  if (w?.platform !== "macos" || w.titlebar !== "none" || w.fullscreen || !root?.traffic_lights)
    return null;
  const sidebar = find(root, "sidebar");
  return (
    (root.traffic_lights[0] + 64) / Number(settings().zoom ?? 1) -
    (sidebar?.hidden ? 0 : (sidebar?.size?.px ?? 0))
  );
}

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

  /** A press on a tab of Herdr's ends there: it moves the tab the drag began on, or selects its own.
   *  @param {TabInfo[]} shown @param {number} i
   *  @param {boolean} detail whether an object was in front when the tab was drawn */
  release(shown, i, detail) {
    const from = this.pressed;
    const { id } = shown[i];
    this.pressed = null;
    if (from !== null && from !== i)
      run("tab.move", { id: shown[from].id, index: shown.findIndex((x) => x.id === id) + 1 });
    else {
      // Herdr tells no change when the active tab is selected again.
      if (detail) showTerminals();
      run("tab.select", { id });
    }
  }

  /** @param {TabInfo[]} shown @param {number} i
   *  @param {{ detail: boolean, space: string | undefined, onResize: any }} o */
  terminal(shown, i, { detail, space, onResize }) {
    const c = shown[i];
    const { keyed, label, dot, program } = decorated(c);
    return terminalTab({
      id: c.id,
      label,
      dot,
      program,
      active: c.active && !detail,
      status: c.status,
      onResize,
      onPress: (e) => {
        this.pressed = i;
        if (e.click_count === 2 && !keyed) run("tab.rename", { id: c.id });
      },
      onRelease: () => this.release(shown, i, detail),
      onMenu: () =>
        void openOverlay({
          mod: "menu",
          kind: "popup",
          width: 200,
          props: { tab: "tab", target: { id: c.id, space } },
        }),
    });
  }

  /** The buttons of the enabled panels. @param {any} root the layout @param {any} space */
  panelButtons(root, space) {
    const panel = find(root, "panel"),
      body = find(root, "panel-body");
    const panels = all("tabs.panel").filter((def) => def.enabled?.() ?? true);
    // The ids Herdr's shared `workspace.panels` lists first, then the other enabled panels.
    const listed = /** @type {string[]} */ (shared("workspace.panels")) ?? ["files", "changes"];
    const ids = panels.map((def) => def.id);
    this.syncPanel(space, panel, body, [...listed, ...ids.filter((id) => !listed.includes(id))]);
    if (isDetail() || !space) return [];
    return panels.map(({ id, label, bordered }) => {
      const on = Boolean(panel && !panel.hidden && body?.active === id);
      return panelButton({
        id,
        label,
        on,
        bordered: Boolean(bordered),
        onClick: () => this.togglePanel(space.id, id, on),
      });
    });
  }

  /** Which entry of the bar is active, among the objects and then Herdr's tabs; it is scrolled into view
   *  when it is another one. @param {ReturnType<typeof openTabs>} objects @param {TabInfo[]} shown */
  reveal(objects, shown) {
    const detail = isDetail();
    const at = detail ? objects.findIndex((o) => o.front) : shown.findIndex((tab) => tab.active);
    const active = detail || at < 0 ? at : objects.length + at;
    const object = objects[active];
    const selected = object ? `${object.kind}-${object.id}` : detail ? undefined : shown[at]?.id;
    if (selected !== this.selected || active !== this.selectedIndex) {
      this.selected = selected;
      this.selectedIndex = active;
      if (active >= 0) this.scroll.scroll_to_item(active);
    }
    return active;
  }

  render() {
    const space = spaces().find((p) => p.active);
    const shown = space?.tabs ?? [];
    const objects = openTabs();
    const detail = isDetail();
    const active = this.reveal(objects, shown);
    const resized = (
      /** @type {unknown} */ _size,
      /** @type {import("gpui-kit").Context} */ cx,
    ) => {
      if (active < 0) return;
      this.scroll.scroll_to_item(active);
      cx.notify();
    };
    // An entry up to the active one that gets wider moves it.
    const follows = (/** @type {number} */ i) => (i <= active ? resized : null);
    const root = layout();
    const w = window();
    const panels = this.panelButtons(root, space);
    return tabBar({
      lights: lightsIn(root, w),
      scroll: this.scroll,
      tabs: [
        ...objects.map((o, i) =>
          objectTab({
            ...o,
            onResize: follows(i),
            onOpen: () => showObject(o.kind, o.id),
            onClose: (cx) => {
              closeObject(o.kind, o.id);
              cx.notify();
            },
          }),
        ),
        ...shown.map((c, i) =>
          this.terminal(shown, i, {
            detail,
            space: space?.id,
            onResize: follows(objects.length + i),
          }),
        ),
        barButton(
          "tab-new",
          "+",
          () => void openOverlay({ mod: "new-menu", kind: "popup", width: 250, height: 512 }),
        ),
      ],
      buttons: [
        ...panels,
        // window() is null without a window (herdr-app check)
        ...(w?.buttons
          ? windowButtons({ platform: w.platform, maximized: w.maximized, run: (c) => void run(c) })
          : []),
      ],
      onResize: resized,
      onRelease: () => {
        this.pressed = null;
      },
      onWheel: (e) => {
        if (!detail && Math.abs(e.delta.y) >= 1) run(e.delta.y > 0 ? "tab.prev" : "tab.next");
      },
    });
  }
}
