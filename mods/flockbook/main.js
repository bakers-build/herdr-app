// Flockbook for herdr-app: one mod, four views. The layout picks the view with props.view
// ("top", "side", "chat", "overview", "ticket", "tickethead"; "settings" is the settings dialog, "palette" the cmd-K one). One folder, because a mod cannot import another mod's files.
import { View, div } from "gpui-kit";
import { props } from "herdr";
import { tokens } from "./state.js";
import { TopView } from "./top.js";
import { SideView } from "./side.js";
import { ChatView } from "./chat.js";
import { TermBar } from "./termbar.js";
import { OverviewView } from "./overview.js";
import { MenuView } from "./menu.js";
import { SettingsView } from "./settings.js";
import { ResourcesView } from "./resources.js";

import { TicketView, TicketHead } from "./ticket.js";
import { ContextView } from "./ctxview.js";
import { PaletteView } from "./palette.js";

const VIEWS = {
  top: TopView,
  side: SideView,
  chat: ChatView,
  termbar: TermBar,
  overview: OverviewView,
  menu: MenuView,
  settings: SettingsView,
  resources: ResourcesView,
  ticket: TicketView,
  tickethead: TicketHead,
  context: ContextView,
  palette: PaletteView,
};

export default class Flockbook extends View {
  // The block's props come from props(); init's first argument is not them.
  /** @param {import("gpui-shell").Props | undefined} _props @param {import("gpui-kit").AsyncContext} cx */
  init(_props, cx) {
    const name = /** @type {keyof typeof VIEWS} */ (props()?.view);
    const Impl = VIEWS[name];
    this.name = name;
    this.view = Impl ? new Impl(cx) : null;
  }

  /** @param {import("gpui-kit").Context} cx */
  async close(cx) {
    // Only some views have a close.
    const view = /** @type {{ close?: (cx: import("gpui-kit").Context) => unknown } | null} */ (
      this.view
    );
    await view?.close?.(cx);
  }

  /** @param {import("gpui-kit").Context} cx */
  render(cx) {
    if (this.view) return this.view.render(cx);
    const t = tokens();
    return div()
      .size_full()
      .p(12)
      .text_color(t.muted)
      .child(
        `Flockbook: unknown view "${this.name}". Use one of ${Object.keys(VIEWS).join(", ")}.`,
      );
  }
}
