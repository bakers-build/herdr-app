// shell/view/settings: the Bakery settings dialog (route shell.settings; sidebar row "Bakery settings", ⌘⇧, or the
// tab menu), over the window as Herdr's own Settings, and laid out like it: sections in a sidebar on the left,
// UPPERCASE headings on the right, a row's title and line on the left and its control on the right.
// Esc, a click beside it or its close button closes it. Settings of a few choices and one line of text, saved in
// <appHome>/flockbook/config.json (store.js); a part or section with a `route` is drawn by that route's view
// (the summaries, the Phone page). Tab moves through the sections, then the choices; Enter or Space picks one.
// Also the update line, which the sidebar shows too.
import { div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, closeOverlay } from "herdr";
import { get } from "../../core/registry.js";
import { controls, picks, smallButton } from "../../ui/components/settings.js";
import { flockIcon, tokens } from "../../ui/theme.js";
import { settingsClosed } from "../state.js";
import {
  setting,
  setSetting,
  loadConfig,
  configBad,
  configPath,
  updateShown,
  dismissUpdate,
} from "../store.js";
import { draw, launch, stop } from "./contributions.js";

/** @typedef {import("../../ui/components/settings.js").Setting} Setting */
/** A part of a section: its heading, then the settings of these keys, or what a route's view draws.
 *  @typedef {[string, string[] | { route: string }]} Part */

/** @type {Setting[]} */
export const SETTINGS = [
  {
    key: "bakers_scope",
    title: "Tickets shows",
    choices: [
      ["mine", "My conductors", "mine"],
      ["all", "All tickets", "all"],
    ],
    about:
      "What the Tickets screen and the switcher (⌃Tab) list when they open: the open tickets on your conductors across every project, or every open ticket you can read.",
    action: "ticket.scope",
  },
  {
    key: "voice_provider",
    title: "Voice provider",
    choices: [
      ["off", "Off", "off"],
      ["wispr", "Wispr Flow", "wispr"],
      ["superwhisper", "Superwhisper", "superwhisper"],
    ],
    about:
      "The microphone button in the reply box dictates with this app. Wispr Flow: hands-free dictation types into the reply box; click again to stop. Superwhisper: its record link (needs Superwhisper).",
  },
  {
    key: "voice_auto",
    title: "Dictate when an agent needs you",
    choices: [
      ["off", "Off", "off"],
      ["on", "On", "on"],
    ],
    about:
      "When the agent in the shown chat stops and waits for you, dictation starts on its own (as over9k's voice pop-up).",
  },
  {
    key: "check_updates",
    title: "Check for updates",
    choices: [
      [true, "On", "on"],
      [false, "Off", "off"],
    ],
    about:
      "Once a day, Flockbook asks GitHub (api.github.com) for its latest release and shows a line when a newer one is out.",
  },
  {
    key: "text_size",
    title: "Text size",
    choices: [
      ["small", "Small", "small"],
      ["default", "Default", "default"],
      ["large", "Large", "large"],
    ],
    about:
      "The size of the messages, code and tables in the chat. ⌥⌘- and ⌥⌘= step it, ⌥⌘0 resets it; Herdr's zoom (⌘- and ⌘=) scales the whole window.",
  },
  {
    key: "status_row",
    title: "Status row",
    choices: [
      ["show", "Show", "show"],
      ["hide", "Hide", "hide"],
    ],
    about: "The model, context, cost, folder and branch above the reply box.",
  },
  {
    key: "remote_helper",
    title: "Helper on other machines",
    choices: [
      ["ask", "Ask", "ask"],
      ["never", "Never", "never"],
    ],
    about:
      "For a tab on another machine, the chat asks before it installs the Flockbook helper there. Never: it does not ask, and nothing runs there. To remove a helper that is already there, choose Ask first.",
  },
  {
    key: "summaries",
    title: "Summaries",
    choices: [
      ["off", "Off", "off"],
      ["on", "On", "on"],
    ],
    about:
      "A model writes two lines about an agent's last turn, for the chat's Since you left card. Off: nothing is sent to a model.",
  },
  // `notes`: a line for the chosen one, under the choices. The row is stacked: its four choices are wide.
  {
    key: "summary_by",
    title: "Written by",
    choices: [
      ["own", "Each agent's own", "own"],
      ["claude", "Claude Code", "claude"],
      ["codex", "Codex", "codex"],
      ["pi", "pi", "pi"],
    ],
    about: "The program that writes the summaries, on its own account.",
    notes: {
      own: "Claude Code, Codex and pi agents each use their own program. A turn goes only where that conversation already goes. Other agents get no summary.",
      claude:
        "Claude Code writes for every agent. The turns of other agents go to Claude Code's provider too.",
      codex: "Codex writes for every agent. The turns of other agents go to Codex's provider too.",
      pi: "pi writes for every agent. The turns of other agents go to pi's provider too.",
    },
  },
  // Experiments, off by default: a switch each (`toggle`).
  {
    key: "experimental_asks",
    title: "Asks (experimental)",
    choices: [
      [false, "Off", "off"],
      [true, "On", "on"],
    ],
    toggle: true,
    about:
      "Answer the agents' questions and approvals as cards in the Bakery. To do this it reads the agent's terminal screen, which can break when the agent's screen changes.",
  },
  {
    key: "experimental_chat",
    title: "Chat view (experimental)",
    choices: [
      [false, "Off", "off"],
      [true, "On", "on"],
    ],
    toggle: true,
    about:
      "Show a run as a chat instead of its terminal, with question cards, and the Resources window. To do this it reads the agent's transcript and screen, which can break when the agent changes them.",
  },
];

// The sidebar's sections; `parts`: [heading, setting keys or a route] in order; `route`: the section's view.
/** @type {{ id: string, label: string, icon: string, parts?: Part[], route?: string }[]} */
export const SECTIONS = [
  { id: "bakers", label: "Bakers", icon: "grid", parts: [["TICKETS", ["bakers_scope"]]] },
  {
    id: "voice",
    label: "Voice",
    icon: "mic",
    parts: [["VOICE", ["voice_provider", "voice_auto"]]],
  },
  {
    id: "general",
    label: "General",
    icon: "sliders",
    parts: [
      ["CHAT", ["text_size", "status_row"]],
      ["WHAT AGENTS DID", { route: "chat.summary-settings" }],
      ["OTHER MACHINES", ["remote_helper"]],
    ],
  },
  { id: "phone", label: "Phone page", icon: "phone", route: "phone.section" },
  { id: "updates", label: "Updates", icon: "refresh", parts: [["UPDATES", ["check_updates"]]] },
  {
    id: "experimental",
    label: "Experimental",
    icon: "tool",
    parts: [["EXPERIMENTAL", ["experimental_asks", "experimental_chat"]]],
  },
];
// The routes the dialog draws, in the order of the sections.
const ROUTES = SECTIONS.flatMap((s) => [
  ...(s.parts ?? []).flatMap(([, p]) => ("route" in p ? [p.route] : [])),
  ...(s.route ? [s.route] : []),
]);

/** @param {string} key */
const def = (key) => /** @type {Setting} */ (SETTINGS.find((x) => x.key === key));

// "Flockbook X is out" with Copy (the one-line install) and Not now. Null when there is nothing to say.
// `full`: the command is written out too (the settings dialog; the sidebar is narrow).
/** @param {import("../../ui/theme.js").Theme} t @param {{ copied?: string | null }} owner @param {boolean} [full] */
export function updateLine(t, owner, full = false) {
  const u = updateShown();
  if (!u) return null;
  const small = smallButton(t);
  /** @param {import("gpui-kit").Context} cx */
  const copy = (cx) => {
    cx.write_to_clipboard?.(/** @type {string} */ (u.command));
    owner.copied = u.latest;
    cx.notify?.();
  };
  return v_flex()
    .id("update-line")
    .w_full()
    .px(10)
    .py(8)
    .gap(6)
    .rounded(8)
    .bg(t.raised)
    .border(1)
    .border_color(t.border)
    .child(div().text_size(12.5).text_color(t.foreground).child(`Flockbook ${u.latest} is out`))
    .when(full, (el) =>
      el.child(
        div()
          .id("update-command")
          .text_size(11.5)
          .font_family("Menlo")
          .text_color(t.muted)
          .child(/** @type {string} */ (u.command)),
      ),
    )
    .child(
      h_flex()
        .gap(6)
        .items_center()
        .child(
          small("update-copy", owner.copied === u.latest ? "Copied" : "Copy install command", copy),
        )
        .child(
          small("update-dismiss", "Not now", (cx) =>
            cx.spawn(async (cx) => {
              await dismissUpdate();
              cx.notify();
            }),
          ),
        ),
    );
}

export class SettingsView {
  /** @param {unknown} _props @param {import("gpui-kit").Context} cx */
  init(_props, cx) {
    /** @type {string | null} */
    this.copied = null;
    this.section = "bakers";
    this.overlay = props()?.overlay ?? null;
    // Once the file is read, as settings.js: the parts fill their fields (the login first), the dialog redraws, then
    // the parts load. The parts are launched below, after this spawn: its first await means `this.views` is set by
    // the time it is read, and its loadConfig runs before the Phone part's poll, as in legacy.
    cx?.spawn?.(async (cx) => {
      await loadConfig();
      const parts = Object.values(this.views);
      for (const v of [...parts].reverse()) v?.loaded?.();
      cx.notify();
      await Promise.all(parts.map((v) => v?.load?.(cx)));
    });
    // The parts other views draw, made with the dialog: their fields (the login, the model) are the dialog's.
    /** @type {Record<string, any>} */
    this.views = Object.fromEntries(ROUTES.map((r) => [r, launch(r, cx)?.c ?? null]));
  }

  /** @param {import("gpui-kit").AsyncContext} cx */
  async close(cx) {
    settingsClosed(this.overlay);
    await stop(Object.values(this.views).filter(Boolean), cx);
  }

  // The setting is saved, then its action (if any) runs with the value.
  /** @param {string} key @param {unknown} value @param {import("gpui-kit").Context} cx */
  choose(key, value, cx) {
    cx.spawn(async (cx) => {
      await setSetting(key, value);
      const action = def(key).action;
      if (action) get("action", action)?.run(value);
      cx.notify();
    });
  }

  /** @param {import("gpui-kit").Context} cx */
  render(cx) {
    const t = tokens();
    const close = div()
      .id("settings-close")
      .size(28)
      .flex()
      .items_center()
      .justify_center()
      .rounded(6)
      .text_color(t.muted)
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_click(() => {
        settingsClosed(this.overlay);
        if (this.overlay) closeOverlay(this.overlay);
      })
      .child(svg(flockIcon("close")).size(14));
    return h_flex()
      .id("settings-screen")
      .size_full()
      .items_start()
      .child(this.nav(t))
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .h_full()
          .child(h_flex().w_full().flex_none().px(16).pt(12).justify_end().child(close))
          .child(div().flex_1().min_h(0).w_full().child(this.content(t, cx))),
      );
  }

  // The sections, as Herdr's Settings: the title, a row a section with its icon (the chosen one filled), and
  // where the settings are saved at the bottom.
  /** @param {import("../../ui/theme.js").Theme} t */
  nav(t) {
    /** @param {string} id @param {import("gpui-kit").Context | undefined} cx */
    const go = (id, cx) => {
      this.section = id;
      cx?.notify?.();
    };
    return v_flex()
      .id("set-nav")
      .w(196)
      .h_full()
      .flex_none()
      .px(12)
      .pt(18)
      .pb(14)
      .gap(2)
      .border_r(1)
      .border_color(t.border)
      .child(
        div().px(10).pb(14).text_size(18).font_semibold().text_color(t.foreground).child("Bakery"),
      )
      .children(
        SECTIONS.map((s, i) => {
          const on = this.section === s.id;
          return h_flex()
            .id(`set-nav-${s.id}`)
            .h(34)
            .px(10)
            .gap(10)
            .items_center()
            .rounded(8)
            .text_size(13.5)
            .tab_index(i + 1)
            .text_color(on ? t.foreground : t.muted)
            .when(on, (el) => el.bg(t.selected))
            .when(!on, (el) => el.hover((x) => x.bg(t.hover)))
            .focus((x) => x.border(1).border_color(t.accent))
            .on_click((_e, cx) => go(s.id, cx))
            .on_key_down((e, cx) => {
              if (picks(e)) {
                cx.stop_propagation?.();
                go(s.id, cx);
              }
            })
            .child(svg(flockIcon(s.icon)).size(15).flex_none())
            .child(div().truncate().child(s.label));
        }),
      )
      .child(div().flex_1())
      .child(
        div()
          .px(10)
          .text_size(11)
          .text_color(t.dim)
          .child(`Saved in ${configPath()}. Changes apply at once.`),
      );
  }

  /** @param {import("../../ui/theme.js").Theme} t @param {import("gpui-kit").Context} cx */
  content(t, cx) {
    const bad = configBad();
    // One set of controls for the whole page, so the tab stops run on through the parts other views draw.
    /** @type {import("../../ui/components/settings.js").Kit} */
    const kit = {
      ...controls(t, { value: setting, bad, first: SECTIONS.length }),
      t,
      def,
      owner: this,
    };
    const { heading, row } = kit;
    /** @param {string} route */
    const part = (route) => (this.views[route] ? draw(this.views[route], cx, kit) : []);
    const sec = SECTIONS.find((x) => x.id === this.section) ?? SECTIONS[0];
    const body = v_flex().w_full().gap(0);
    if (bad)
      body.child(
        div()
          .id("set-bad")
          .mt(12)
          .p(10)
          .rounded(8)
          .bg(t.raised)
          .border(1)
          .border_color(t.blocked)
          .text_size(12.5)
          .text_color(t.foreground)
          .child(
            "config.json could not be read (it is not valid JSON), so the defaults apply. Fix the file or remove it to change these here.",
          ),
      );
    for (const [h, keys] of sec.parts ?? []) {
      body.child(heading(h));
      if ("route" in keys) body.children(part(keys.route));
      else for (const k of keys) body.child(row(def(k), (v, cx) => this.choose(k, v, cx)));
    }
    if (sec.route) body.children(part(sec.route));
    if (sec.id === "updates" && updateShown())
      body.child(
        div()
          .pt(16)
          .child(/** @type {import("gpui-kit").Element} */ (updateLine(t, this, true))),
      );
    return v_flex()
      .id("settings-root")
      .size_full()
      .overflow_y_scrollbar()
      .px(32)
      .pb(24)
      .child(body);
  }
}
