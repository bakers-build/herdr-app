// shell/view/side: the panel's row of tabs (block side-tabs) and the view of the chosen one (block
// side, a child of the panel's stack). With an open object in front the tabs are the ones modules
// added for its kind (core/side.js); with Herdr's tabs in front they are Files and Changes, like
// their buttons in the tab bar.
import { div } from "gpui-kit";
import { layout } from "herdr";
import { isDetail } from "../../core/front.js";
import { findNode, showPanel } from "../../core/herdr.js";
import { all } from "../../core/registry.js";
import { chooseTab, chosenTab, openObject, sideTabs, syncSide } from "../../core/side.js";
import { follow } from "../../core/signal.js";
import { tabStrip } from "../../ui/components/tab-strip.js";
import { tokens } from "../../ui/theme.js";
import { launch, settle, stop } from "./contributions.js";

/** The tabs to draw. @returns {import("../../ui/components/tab-strip.js").StripTab[]} */
function entries() {
  if (!isDetail()) {
    const active = findNode(layout(), "panel-body")?.active;
    return all("tabs.panel")
      .filter((def) => def.enabled?.() ?? true)
      .map((def) => ({
        id: def.id,
        label: def.label,
        on: active === def.id,
        choose: () => showPanel(def.id),
      }));
  }
  const o = openObject();
  if (!o) return [];
  const chosen = chosenTab(o.kind, o.id)?.id;
  return sideTabs(o.kind, o.id).map((tab) => ({
    id: tab.id,
    label: tab.label(o.id),
    count: tab.count?.(o.id) ?? 0,
    on: tab.id === chosen,
    choose: () => {
      chooseTab(o.kind, tab.id);
      syncSide();
    },
  }));
}

export class SideTabs {
  /** @param {unknown} _props @param {import("gpui-kit").AsyncContext} cx */
  init(_props, cx) {
    follow(cx);
  }

  render() {
    return tabStrip("side-tabs", "side-tab", entries());
  }
}

export class SideBody {
  /** @type {Map<string, any>} the views by route, each made once */
  views = new Map();

  /** @param {unknown} _props @param {import("gpui-kit").AsyncContext} cx */
  init(_props, cx) {
    const started = [];
    for (const { route } of all("side.tab")) {
      const s = this.views.has(route) ? null : launch(route, cx);
      if (!s) continue;
      this.views.set(route, s.c);
      started.push(s);
    }
    settle(started, cx);
    follow(cx);
  }

  /** @param {import("gpui-kit").Context} cx */
  render(cx) {
    const o = isDetail() ? openObject() : null;
    const tab = o && chosenTab(o.kind, o.id);
    const view = tab ? this.views.get(tab.route) : null;
    return view ? view.render(cx) : div().size_full().bg(tokens().surface);
  }

  /** @param {import("gpui-kit").AsyncContext} cx */
  async close(cx) {
    await stop([...this.views.values()], cx);
  }
}
