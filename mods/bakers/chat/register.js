// chat/register: what the chat module contributes to the registry: the chat screen, the terminal window's bar,
// the top bar's terminal button, the context dialog, the settings' summaries part, the terminal and text size key
// commands, and the menu actions that reach an agent.
import { agents, setShared } from "herdr";
import { define } from "../core/registry.js";
import {
  activeTab,
  canSwitchView,
  currentTerminal,
  screenFor,
  setTabView,
} from "../shell/state.js";
import { setting } from "../shell/store.js";
import { send } from "./commands.js";
import { forgetChatLog, openTerminal, stepTextSize } from "./state.js";
import { ChatView } from "./view/chat.js";
import { ContextView } from "./view/context.js";
import { SummarySettings } from "./view/summary-settings.js";
import { TermBar } from "./view/termbar.js";
import { TerminalButton } from "./view/terminal-button.js";

export function register() {
  define("route", "chat.screen", { view: ChatView }); // the chat block
  define("route", "chat.termbar", { view: TermBar }); // the terminal window's bar (openTerminal's layout)
  define("route", "chat.terminal-button", { view: TerminalButton });
  define("top.tool", "chat.terminal-button", { order: 0, route: "chat.terminal-button" });
  // The composer's context strip opens it: openRoute("chat.context", { path }).
  define("route", "chat.context", {
    view: ContextView,
    open: { kind: "dialog", width: 520, height: 0.72 },
  });
  define("route", "chat.summary-settings", { view: SummarySettings }); // the settings' WHAT AGENTS DID
  // ⌃`: flips Chat and Terminal (as ⌘K's "Show as terminal") where a tab has one agent, else the agent's terminal
  // window. It keeps an open overlay (the palette) open. With the chat view off (an experiment) it does nothing.
  define("bakery.command", "terminal", {
    keep: true,
    run: () => {
      if (!setting("experimental_chat")) return;
      const tab = /** @type {import("herdr").TabInfo} */ (activeTab());
      if (canSwitchView(tab))
        return setTabView(tab, screenFor(tab) === "tab" ? "chat" : "terminal");
      return openTerminal(currentTerminal());
    },
  });
  define("bakery.task", "chat.forget", { every: null, now: true, run: forgetChatLog });
  for (const c of ["text-smaller", "text-larger", "text-default"])
    define("bakery.command", c, { run: () => stepTextSize(c) });
  define("action", "chat.terminal", {
    run: (/** @type {{ address: string }} */ a) =>
      openTerminal(agents().find((x) => x.address === a.address) ?? null),
  });
  // The reply box's model and effort pickers: Claude Code's own command, typed into the agent.
  define("action", "chat.agent-cmd", {
    run: (/** @type {{ kind: string, address: string, value: string, text: string }} */ a) => {
      setShared(`bakers.pick.${a.kind}.${a.address}`, a.value);
      return send(a.address, a.text, [], null);
    },
  });
}
