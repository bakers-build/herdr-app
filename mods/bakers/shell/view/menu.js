// shell/view/menu: right-click menus: a popup at the pointer with one row per item (shell/state.js openMenu).
// The items are data (a command and its arguments, or an action id) because the popup is another copy of the mod.
import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, run, closeOverlay } from "herdr";
import { get } from "../../core/registry.js";
import { tokens } from "../../ui/theme.js";
import { MENU_PAD as PAD, MENU_ROW_H as ROW_H, shownScreen, machineOf } from "../state.js";
import { setting } from "../store.js";

/** @typedef {import("../state.js").MenuItem} MenuItem */

// An item's command, else its action (registered under "action", run with the item's args).
/** @param {MenuItem} item */
export function act(item) {
  if (item.cmd) return run(item.cmd, item.args ?? {});
  return get("action", item.act ?? "")?.run(item.args ?? {}) ?? null;
}

// The items for a tab pill or an Overview card.
/** @param {import("herdr").TabInfo} tab
 *  @param {{ agent?: import("herdr").AgentInfo | null, spaceId?: string | null, list?: import("herdr").TabInfo[] }} [opts] */
export function tabItems(tab, { agent = null, spaceId = null, list = [] } = {}) {
  const i = list.findIndex((x) => x.id === tab.id);
  const machine = machineOf(agent?.address);
  const shown = tab.active && !spaceId; // the bar's shown tab: the screen and split items apply
  // The chat view is an experiment: off, a run shows its terminal and no chat card asks before a helper goes.
  const chat = setting("experimental_chat");
  return [
    spaceId && !tab.active
      ? { label: "Open", act: "shell.open-tab", args: { space: spaceId, tab: tab.id } }
      : null,
    { label: "Rename…", cmd: "tab.rename", args: { id: tab.id } },
    i > 0
      ? { label: "Move left", cmd: "tab.move", args: { id: tab.id, index: list[i - 1].index } }
      : null,
    i >= 0 && i < list.length - 1
      ? { label: "Move right", cmd: "tab.move", args: { id: tab.id, index: list[i + 1].index } }
      : null,
    agent
      ? {
          label: "Open terminal",
          act: "chat.terminal",
          args: { address: agent.address },
          sep: true,
        }
      : null,
    shown && agent && chat
      ? shownScreen() === "tab"
        ? { label: "Show chat", act: "shell.chat" }
        : { label: "Show panes", act: "shell.panes" }
      : null,
    shown ? { label: "Split right", cmd: "pane.split", args: { direction: "right" } } : null,
    shown ? { label: "Split down", cmd: "pane.split", args: { direction: "down" } } : null,
    // Never: nothing runs there, and nothing is removed from here either; the line says where to change that.
    machine && chat
      ? setting("remote_helper") !== "never"
        ? {
            label: `Remove helper from ${machine}…`,
            act: "shell.remove-helper",
            args: { machine },
            sep: true,
          }
        : {
            label: "Remove helper: choose Ask in Bakery settings first…",
            act: "shell.settings",
            sep: true,
          }
      : null,
    { label: "Put away", cmd: "tab.settle", args: { id: tab.id }, sep: true },
    { label: "Close tab", act: "shell.close-tab", args: { id: tab.id }, danger: true },
  ];
}

/** @param {import("herdr").SpaceInfo} space */
export function spaceItems(space) {
  return [
    { label: "New tab here", cmd: "tab.new", args: { space: space.id } },
    { label: "Rename…", cmd: "space.rename", args: { id: space.id } },
    {
      label: "Close workspace…",
      cmd: "space.close",
      args: { id: space.id },
      danger: true,
      sep: true,
    },
  ];
}

export class MenuView {
  /** @param {import("gpui-kit").Context} _cx */
  render(_cx) {
    const t = tokens();
    const p = props() ?? {};
    const rows = [];
    for (const [i, item] of (p.items ?? []).entries()) {
      if (item.sep) rows.push(div().h(1).mx(6).my(4).bg(t.border));
      rows.push(
        h_flex()
          .id(`menu-${i}`)
          .h(ROW_H)
          .px(10)
          .items_center()
          .rounded(6)
          .text_size(13)
          .text_color(item.danger ? t.blocked : t.foreground)
          .hover((s) => s.bg(t.hover))
          .on_click((_e, cx) => {
            closeOverlay(p.overlay);
            // The clipboard needs the chooser's cx.
            if (item.act === "copy") cx?.write_to_clipboard?.(item.args?.text ?? "");
            else act(item);
          })
          .child(div().truncate().child(item.label)),
      );
    }
    return v_flex().size_full().p(PAD).gap(0).children(rows);
  }
}
