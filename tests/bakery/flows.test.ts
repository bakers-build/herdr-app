// Every Bakery flow as data, and what it does today: the commands, shared writes, overlays, toasts and bakers
// writes the legacy mods make. A flow's bakers port must make the same (compared once the port is ready).
import { afterEach, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { cx, env, flush } from "../harness";
import { seedFeed } from "../fixtures/bakery";
import { effects, snapshot } from "./normalise";
import {
  FEED_MINE,
  T0,
  answerTools,
  base,
  cleanup,
  detail,
  findId,
  modernReady,
  mountLegacy,
  mountRoute,
  runLogs,
  scene,
  spaces,
} from "./scenes";

const registry = await import("../../mods/bakers/core/registry.js");
const legacyTop = await import("../../mods/bakery/top.js");
const SHELL_STATE = new URL("../../mods/bakers/shell/state.js", import.meta.url);

type Mods = Record<string, boolean>;
type Step =
  | { click: string }
  | { key: [string, string] }
  | { modifiers: [string, Mods] }
  | { command: string }
  /** A mouse handler (`_h` name) of the element, with its event. */
  | { mouse: [string, string, unknown?] }
  /** Text typed into the first input under the element. */
  | { type: [string, string] };
type Flow = {
  name: string;
  /** The scene the flow starts on; null for a command: effects only, nothing drawn. */
  scene: string | null;
  steps: Step[];
  /** Routes and bakery.command names the new side needs. */
  needs: string[];
  /** The world's changes for this flow, after the scene's setup. */
  setup?: () => void;
  /** A text the scene shows once the steps ran (an error kept on a card, not a toast). */
  shows?: string;
};

const MIN = 60_000;
const Q = `HERDRAPP-41:question:${T0 - 2 * MIN}`;
const PLAN = `HERDRAPP-42:plan_ready:${T0 - 3 * MIN}`;
const ASK = "t7:0:ztntfp";

/** A ticket's row changed, in the mine feed. */
const patch = (id: string, p: Record<string, unknown>) =>
  seedFeed("mine", {
    ...FEED_MINE,
    rows: FEED_MINE.rows.map((r) => (r.identifier === id ? { ...r, ...p } : r)),
  });
// The CLI answers a write with text that is not JSON.
const garbled = () => answerTools(() => ({ code: 0, stdout: "Done, no JSON", stderr: "" }));
const cmd = (name: string, needs: string[], setup?: () => void, steps?: Step[]): Flow => ({
  name: `command ${name}`,
  scene: null,
  steps: steps ?? [{ command: name }],
  needs,
  setup,
});

const FLOWS: Flow[] = [
  // Every legacy command (keys.json bakery.<command>).
  cmd("terminal", ["terminal"]),
  {
    ...cmd("terminal", ["terminal", "chat.termbar"], () => {
      env.spaces = spaces("tb3");
      env.focused = { ...env.focused, tab: "tb3", pane: "p3", terminal: "t3", agent: null };
    }),
    name: "command terminal on a shell tab",
  },
  cmd("actions", ["actions", "ticket.palette"]),
  cmd("pal:needs", ["pal", "ticket.palette"]),
  cmd("pal:tickets", ["pal", "ticket.palette"]),
  cmd("pal:new", ["pal", "ticket.palette"]),
  cmd("open:HERDRAPP-41", ["open"]),
  cmd("asks", ["asks"]),
  cmd("needs", ["needs"]),
  cmd("sidebar", ["sidebar"]),
  cmd("overview", ["overview"]),
  cmd("settings", ["settings", "shell.settings"]),
  { ...cmd("resources", ["resources", "resources.panel"]), name: "command resources while off" },
  {
    ...cmd("resources", ["resources", "resources.panel"], () => {
      env.shared["bakery.res.on"] = true;
    }),
    name: "command resources while on",
  },
  cmd("text-smaller", ["text-smaller"]),
  cmd("text-larger", ["text-larger"]),
  {
    ...cmd("text-default", ["text-default"], () => {
      // The settings file as the top bar read it.
      const text = '{\n  "text_size": "large"\n}\n';
      env.files[`${env.appHome}/flockbook/config.json`] = text;
      env.shared["bakery.config"] = { file: { text_size: "large" }, bad: false, text };
    }),
    name: "command text-default from Large",
  },
  {
    ...cmd("move-left", ["move-left"], () => {
      env.spaces = spaces("tb2");
    }),
    name: "command move-left on the second tab",
  },
  cmd("move-right", ["move-right"]),
  cmd("nosuch", []),
  {
    ...cmd("settings", ["settings", "shell.settings"], undefined, [
      { command: "settings" },
      { command: "settings" },
    ]),
    name: "settings opened twice",
  },
  {
    ...cmd(
      "resources",
      ["resources", "resources.panel"],
      () => {
        env.shared["bakery.res.on"] = true;
      },
      [{ command: "resources" }, { command: "resources" }],
    ),
    name: "Resources toggle: open, then close",
  },

  // Tickets.
  { name: "Tickets row click", scene: "tickets", steps: [{ click: "tk-HERDRAPP-42" }], needs: [] },
  { name: "Tickets scope All", scene: "tickets", steps: [{ click: "seg-all" }], needs: [] },
  { name: "Tickets project chip", scene: "tickets", steps: [{ click: "pf-p-app" }], needs: [] },

  // The ticket head's tabs.
  {
    name: "head tab Run with a live terminal",
    scene: "head-ticket",
    steps: [{ click: "detail-run" }],
    needs: [],
  },
  {
    name: "head tab Run with a herdr CLI run log",
    scene: "head-ticket",
    steps: [{ click: "detail-run" }],
    needs: [],
    setup: () => {
      detail("ticket", { identifier: "HERDRAPP-42" });
      env.shared["bakers.cli"] = [{ pane: "w1-2", status: "idle", cwd: "/w/herdrapp-42" }];
      runLogs["herdrapp-42"] =
        "/home/test/.cache/bakers/agent-homes/claude/x/projects/-w-herdrapp-42/cd34.jsonl";
    },
  },
  {
    name: "head tab Run with no log",
    scene: "head-ticket",
    steps: [{ click: "detail-run" }],
    needs: [],
    // A run the server knows, with no terminal here, no herdr CLI agent and no log.
    setup: () => {
      detail("ticket", { identifier: "HERDRAPP-42" });
      patch("HERDRAPP-42", {
        run: { number: 8, state: "running", started: T0 - 30 * MIN, agent: null },
      });
    },
  },
  { name: "head tab Ask", scene: "head-ticket", steps: [{ click: "detail-ask" }], needs: [] },

  // The cmd-K palette.
  {
    name: "palette Enter on a Needs you row",
    scene: "palette-needs",
    steps: [{ key: ["palette", "enter"] }],
    needs: [],
  },
  {
    name: "palette freeze",
    scene: "palette-ticket",
    steps: [{ click: "pal-t-freeze" }, { key: ["palette", "enter"] }],
    needs: [],
    setup: () => patch("HERDRAPP-41", { frozen: false }),
  },
  {
    name: "palette unfreeze",
    scene: "palette-ticket",
    steps: [{ click: "pal-t-freeze" }],
    needs: [],
  },
  {
    name: "palette state",
    scene: "palette-ticket",
    steps: [{ click: "pal-t-state" }, { key: ["palette", "enter"] }],
    needs: [],
  },
  {
    name: "palette approve plan (HERDRAPP-42)",
    scene: "palette-needs",
    steps: [
      { key: ["palette", "down"] },
      { key: ["palette", "cmd-k"] },
      { click: "pal-t-approve" },
    ],
    needs: [],
  },
  {
    name: "palette cancel run",
    scene: "palette-ticket",
    steps: [
      { click: "pal-t-cancel" },
      { type: ["pal-field", "Wrong runner"] },
      { key: ["palette", "enter"] },
    ],
    needs: [],
  },
  {
    name: "palette new ticket",
    scene: "palette-new",
    steps: [{ type: ["pal-field", "Ship the port"] }, { key: ["palette", "enter"] }],
    needs: [],
  },
  {
    name: "palette cmd-K on a ticket row",
    scene: "palette-tickets",
    steps: [{ key: ["palette", "cmd-k"] }, { key: ["palette", "enter"] }],
    needs: [],
  },
  {
    name: "palette Esc",
    scene: "palette-root",
    steps: [{ key: ["palette", "escape"] }],
    needs: [],
  },

  // The ticket switcher.
  {
    name: "switcher ctrl held, then released",
    scene: "switcher",
    steps: [{ modifiers: ["switcher", { control: true }] }, { modifiers: ["switcher", {}] }],
    needs: [],
  },
  { name: "switcher Esc", scene: "switcher", steps: [{ key: ["switcher", "escape"] }], needs: [] },
  {
    name: "switcher Enter on a CLI run",
    scene: "switcher",
    // A blocked herdr CLI agent puts SHOP-12 second, after HERDRAPP-41.
    steps: [{ key: ["switcher", "down"] }, { key: ["switcher", "enter"] }],
    needs: [],
    setup: () => {
      env.shared["bakers.cli"] = [{ pane: "w2-1", status: "blocked", cwd: "/w/shop/shop-12" }];
    },
  },
  {
    name: "switcher cmd-shift-K stays open after release",
    scene: "switcher",
    steps: [
      { modifiers: ["switcher", { platform: true, shift: true }] },
      { modifiers: ["switcher", {}] },
    ],
    needs: [],
  },

  // The top bar.
  { name: "top tab click", scene: "top", steps: [{ click: "tab-tb2" }], needs: [] },
  { name: "top tab close", scene: "top", steps: [{ click: "close-tb1" }], needs: [] },
  {
    name: "top tab right-click menu",
    scene: "top",
    steps: [{ mouse: ["tab-tb2", "on_mouse_down_right", {}] }],
    needs: ["shell.menu"],
  },
  {
    name: "top tab drag",
    scene: "top",
    steps: [
      { mouse: ["tab-tb1", "on_mouse_down", { position: { x: 100, y: 20 } }] },
      {
        mouse: [
          "tab-tb3",
          "on_mouse_move",
          { position: { x: 300, y: 20 }, local_position: { x: 50, y: 10 }, bounds: { width: 60 } },
        ],
      },
      { mouse: ["tabs", "on_mouse_up", { position: { x: 300, y: 20 } }] },
    ],
    needs: [],
  },

  // The sidebar.
  {
    name: "sidebar space drag",
    scene: "side",
    steps: [
      { click: "spaces-fold" },
      { mouse: ["space-sp1", "on_mouse_down", { position: { x: 20, y: 100 } }] },
      {
        mouse: [
          "space-sp2",
          "on_mouse_move",
          { position: { x: 20, y: 160 }, local_position: { x: 20, y: 20 }, bounds: { height: 30 } },
        ],
      },
      { mouse: ["spaces", "on_mouse_up", { position: { x: 20, y: 160 } }] },
    ],
    needs: [],
  },
  { name: "sidebar Asks", scene: "side", steps: [{ click: "side-asks" }], needs: [] },
  { name: "sidebar Tickets", scene: "side", steps: [{ click: "side-overview" }], needs: [] },
  {
    name: "sidebar a project ticket's Run button",
    scene: "side",
    steps: [{ click: "rnb-HERDRAPP-43" }],
    needs: [],
  },
  {
    name: "sidebar peek opens at the window's edge",
    scene: "top",
    steps: [{ mouse: ["top-root", "on_mouse_move", { position: { x: 2, y: 300 } }] }],
    needs: ["shell.side"],
  },
  {
    name: "sidebar peek closes when the pointer leaves",
    scene: "side-peek",
    steps: [{ mouse: ["side-root", "on_hover", false] }],
    needs: [],
    setup: () => {
      env.shared["bakery.sidebar.peek"] = "o1";
    },
  },

  // The Asks screen.
  {
    name: "Asks answer a question",
    scene: "asks",
    steps: [{ click: `q-${Q}-1-a` }, { click: `sendq-${Q}` }],
    needs: [],
  },
  {
    name: "Asks answer failing at unfreeze",
    scene: "asks",
    steps: [{ click: `q-${Q}-1-a` }, { click: `sendq-${Q}` }],
    needs: [],
    setup: () =>
      answerTools((name) =>
        /ticket_update$/.test(name)
          ? {
              code: 1,
              stdout: "",
              stderr: JSON.stringify({ error: { message: "Ticket is locked." } }),
            }
          : undefined,
      ),
    shows: "Ticket is locked.",
  },
  {
    name: "Asks approve plan twice within 4 s",
    scene: "asks",
    steps: [{ click: `approve-${PLAN}` }, { click: `approve-${PLAN}` }],
    needs: [],
  },
  {
    name: "Asks an agent option key",
    scene: "asks",
    steps: [{ click: `opt-${ASK}-1` }],
    needs: [],
  },

  // The chat.
  {
    name: "chat send",
    scene: "chat",
    steps: [{ type: ["box", "Run them again"] }, { click: "send" }],
    needs: [],
  },
  { name: "chat card approve", scene: "chat", steps: [{ click: "chat-card-allow" }], needs: [] },
  {
    name: "chat composer opens the context dialog",
    scene: "chat",
    steps: [{ click: "ctx-strip" }],
    needs: ["chat.context"],
  },

  // Settings.
  {
    name: "settings choose bakers_scope All",
    scene: "settings-bakers",
    steps: [{ click: "set-bakers_scope-all" }],
    needs: [],
  },

  // The bakers CLI printing unreadable output: the error names the write.
  {
    name: "unreadable CLI output: palette state change",
    scene: "palette-ticket",
    steps: [{ click: "pal-t-state" }, { key: ["palette", "enter"] }],
    needs: [],
    setup: garbled,
  },
  {
    name: "unreadable CLI output: palette approve plan",
    scene: "palette-needs",
    steps: [
      { key: ["palette", "down"] },
      { key: ["palette", "cmd-k"] },
      { click: "pal-t-approve" },
    ],
    needs: [],
    setup: garbled,
  },
  {
    name: "unreadable CLI output: Asks answer",
    scene: "asks",
    steps: [{ click: `q-${Q}-1-a` }, { click: `sendq-${Q}` }],
    needs: [],
    setup: garbled,
    shows: "bakers returned unreadable output for tool_api__bakers_comment_create",
  },
];

/** A key press as Herdr sends it, e.g. "cmd-k". */
function keyEvent(keystroke: string) {
  const parts = keystroke.split("-");
  const k = parts.pop() as string;
  return {
    key: k,
    keystroke,
    key_char: k.length === 1 ? k : undefined,
    modifiers: {
      platform: parts.includes("cmd"),
      control: parts.includes("ctrl"),
      alt: parts.includes("alt"),
      shift: parts.includes("shift"),
      function: false,
    },
  };
}

/** The first text field (Input or Textarea) at or under `el`. */
function field(el: any): any {
  if (!el || typeof el !== "object" || !("nodes" in el)) return null;
  if (el.kind === "Input" || el.kind === "Textarea") return el.arg;
  for (const n of el.nodes) {
    const f = field(n);
    if (f) return f;
  }
  return null;
}

type Side = "legacy" | "new";

async function step(s: Step, view: any, side: Side) {
  if ("command" in s) {
    if (side === "legacy") legacyTop.command(s.command);
    else await (await import(SHELL_STATE.href)).dispatch(s.command);
    return;
  }
  const v = Object.values(s)[0];
  const id = Array.isArray(v) ? v[0] : v;
  const el = findId(view.render(cx()), id);
  if (!el) throw new Error(`no element ${id}`);
  const h = el._h;
  if ("click" in s) h.on_click({ click_count: 1, modifiers: {} }, cx());
  else if ("key" in s) h.on_key_down(keyEvent(s.key[1]), cx());
  else if ("modifiers" in s)
    h.on_modifiers_changed(
      {
        modifiers: {
          platform: false,
          control: false,
          alt: false,
          shift: false,
          function: false,
          ...s.modifiers[1],
        },
      },
      cx(),
    );
  else if ("mouse" in s) h[s.mouse[1]](s.mouse[2], cx());
  else field(el).type(s.type[1]);
}

/** Runs a flow on one side: its effects from the first step on. */
async function play(f: Flow, side: Side) {
  let view: any = null;
  if (f.scene)
    view = (await (side === "legacy" ? mountLegacy : mountRoute)(scene(f.scene), f.setup)).view;
  else {
    base();
    f.setup?.();
  }
  const from = env.calls.length;
  for (const s of f.steps) {
    await step(s, view, side);
    await flush();
  }
  return {
    effects: effects(env.calls.slice(from)),
    shown: view && JSON.stringify(snapshot(view.render(cx()))),
  };
}

/** The new side can run the flow: dispatch exists, and the flow's scene and needs are registered. */
async function modernFlowReady(f: Flow) {
  if (!existsSync(SHELL_STATE) || !(await import(SHELL_STATE.href)).dispatch) return false;
  if (f.scene && !modernReady(scene(f.scene))) return false;
  return f.needs.every(
    (n) => registry.get("route", n) !== null || registry.get("bakery.command", n) !== null,
  );
}

afterEach(cleanup);

for (const f of FLOWS)
  test(f.name, async () => {
    const legacy = await play(f, "legacy");
    expect(legacy.effects).toMatchSnapshot();
    if (f.shows) expect(legacy.shown).toContain(f.shows);
    if (await modernFlowReady(f)) {
      cleanup();
      const now = await play(f, "new");
      expect(now.effects).toEqual(legacy.effects);
      if (f.shows) expect(now.shown).toContain(f.shows);
    }
  });

test("flow names are unique", () => {
  expect(new Set(FLOWS.map((f) => f.name)).size).toBe(FLOWS.length);
});
