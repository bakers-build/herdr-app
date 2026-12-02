// The Bakery's frame state: the Chat | Terminal switch, the key commands, the screen sync and machineOf. The
// viewswitch cases, the command cases of top and the machineOf case of remote, each under its legacy file's name.
import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  fake,
  log,
  agent,
  space,
  seedChatLog,
  seedFeed,
  useBakery,
  byId,
  fakeCx,
} from "../fixtures/bakery.ts";

const { screenFor, setTabView, canSwitchView, syncScreen, machineOf, dispatch } = await import(
  "../../mods/bakers/shell/state.js"
);
const { props } = await import("herdr");
// The top bar's view (the route shell.top), made as Herdr makes it: init(props(), cx).
const { TopView: ShellTop } = await import("../../mods/bakers/shell/view/top.js");
const shellTop = () => {
  const v = new ShellTop();
  v.init(props(), fakeCx());
  return v;
};
// top.js command: the key commands go through dispatch now.
const command = dispatch;

useBakery();

describe("viewswitch", () => {
  const tab = (id, extra = {}) => ({
    id,
    index: 1,
    name: "run",
    named: true,
    active: true,
    status: null,
    panes: 1,
    settled: false,
    ...extra,
  });
  beforeEach(() => {
    fake.agents = [agent("t1", "idle", { tab: "tb1" })];
    fake.spaces = [space("sp1", { tabs: [tab("tb1")] })];
  });

  test("a tab with one agent switches between Chat and Terminal, kept per tab", () => {
    const tb = fake.spaces[0].tabs[0];
    assert.ok(canSwitchView(tb));
    assert.equal(screenFor(tb), "chat");
    setTabView(tb, "terminal");
    assert.equal(screenFor(tb), "tab");
    assert.equal(fake.shared["bakery.screen"], "tab");
    setTabView(tb, "chat");
    assert.equal(screenFor(tb), "chat");
  });

  test("⌃` flips the switch where it shows; no switch while the chat shows a run's log", () => {
    const tb = fake.spaces[0].tabs[0];
    command("terminal");
    assert.equal(screenFor(tb), "tab");
    command("terminal");
    assert.equal(screenFor(tb), "chat");
    seedChatLog({ identifier: "HA-1" });
    assert.equal(canSwitchView(tb), false);
  });

  test("⌘K in a run: Show run becomes Show run as terminal, then as chat; elsewhere it stays Show run", async () => {
    const { PaletteView } = await import("../../mods/bakers/ticket/view/palette.js");
    const { fakeCx } = await import("../fixtures/bakery.ts");
    const { props } = await import("herdr");
    const tb = fake.spaces[0].tabs[0];
    fake.terminals = [{ address: "t1", state: "live", labels: { "bakers.ticket": "HA-1" } }];
    seedFeed("mine", {
      rows: [
        {
          identifier: "HA-1",
          title: "One",
          state: "working",
          project: { id: "p1", name: "x" },
          labels: [],
          run: { number: 1, state: "running" },
        },
      ],
    });
    fake.shared["bakery.screen"] = "chat";
    const items = () => {
      fake.props = { view: "palette", overlay: "o1", ticket: "HA-1" };
      const cx = fakeCx();
      cx.focus_handle = () => ({ release() {} });
      const v = new PaletteView();
      v.init(props(), cx);
      return v.items().filter((x) => x.id === "t-view" || x.id === "t-run");
    };
    assert.deepEqual(
      items().map((x) => x.label),
      ["Show run as terminal"],
    );
    items()[0].run();
    assert.equal(screenFor(tb), "tab");
    assert.deepEqual(
      items().map((x) => x.label),
      ["Show run as chat"],
    );
    fake.shared["bakery.screen"] = "ticket";
    assert.deepEqual(
      items().map((x) => x.label),
      ["Show run"],
      "on the ticket page",
    );
  });
});

describe("top", () => {
  const tab = (id, index, extra = {}) => ({
    id,
    index,
    name: String(index),
    named: false,
    active: false,
    status: null,
    panes: 1,
    zoomed: false,
    settled: false,
    settled_at: null,
    changed_at: null,
    working_since: null,
    ...extra,
  });

  beforeEach(() => {
    fake.spaces = [
      space("sp1", {
        tabs: [
          tab("tb-t1", 1, {
            active: true,
            status: "working",
            name: "api",
            named: true,
          }),
          tab("tb-t2", 2, { status: "done" }),
          tab("tb-t3", 3, { status: "blocked" }),
          tab("tb-sh", 4),
          tab("tb-gone", 5, { settled: true }),
        ],
      }),
    ];
    fake.agents = [
      agent("t1", "working", { tab_name: "api" }),
      agent("t2", "done"),
      agent("t3", "blocked", {
        codex: true,
        program: {
          key: "codex",
          name: "Codex",
          icon: "icons/codex.svg",
          tint: true,
          agent: true,
        },
      }),
      agent("t9", "idle", { space: "sp2" }),
    ];
    fake.layout = {
      id: "root",
      traffic_lights: [18, 22],
      children: [
        { id: "sidebar", hidden: true },
        { id: "screen", active: "chat" },
      ],
    };
  });

  // TopView's sync and command: syncScreen with the view as its owner, and dispatch.
  const TopView = class {
    sync() {
      syncScreen(this);
    }
    /** @param {string} c */
    command(c) {
      command(c);
    }
  };

  test("the screen follows the shown tab when it changes (keys, new tab), not otherwise", () => {
    const top = new TopView();
    top.sync();
    assert.deepEqual(
      log.run,
      [["layout.select", { stack: "screen", child: "chat" }]],
      "first look: the agent tab's chat",
    );
    log.run = [];
    top.sync();
    assert.deepEqual(log.run, [], "a screen picked by hand stays while the tab stays");
    fake.spaces[0].tabs.forEach((x) => {
      x.active = x.id === "tb-sh";
    });
    top.sync();
    assert.deepEqual(log.run, [["layout.select", { stack: "screen", child: "tab" }]]);
    fake.agents.push(agent("t5", "idle", { tab: "tb-sh" }));
    top.sync();
    assert.deepEqual(
      log.run.at(-1),
      ["layout.select", { stack: "screen", child: "chat" }],
      "an agent started in the shell tab",
    );
  });

  test("key commands: move the tab, flip chat and terminal (a window for a split tab), Asks and Tickets", () => {
    const top = new TopView();
    top.command("move-right");
    assert.deepEqual(log.run.at(-1), ["tab.move", { id: "tb-t1", index: 2 }]);
    log.run = [];
    top.command("move-left");
    assert.deepEqual(log.run, [], "the first tab cannot move left");
    // A tab with one agent: the key flips between its chat and its terminal.
    top.command("terminal");
    assert.deepEqual(log.run.at(-1), ["layout.select", { stack: "screen", child: "tab" }]);
    top.command("terminal");
    assert.deepEqual(log.run.at(-1), ["layout.select", { stack: "screen", child: "chat" }]);
    assert.equal(log.overlays.length, 0, "no window for a one-agent tab");
    // A split tab cannot flip: the agent's terminal opens in a window.
    fake.spaces[0].tabs[0].panes = 2;
    top.command("terminal");
    assert.deepEqual(log.overlays.at(-1).layout.children[1].content, {
      terminal: "t1",
    });
    top.command("asks");
    assert.deepEqual(log.run.at(-1), ["layout.select", { stack: "screen", child: "asks" }]);
    top.command("overview");
    assert.deepEqual(log.run.at(-1), ["layout.select", { stack: "screen", child: "overview" }]);
  });

  // Issue #11, item 5: an agent that stopped reporting its status (hc lists it as zsh) leaves a tab with no agent.
  // The Terminal button and ctrl-` then open the tab's focused terminal, else its first one.
  // The button half clicks the Terminal button inside the top bar (shell.top); the key half goes through dispatch.
  // The bar's view is the route chat.termbar (legacy "termbar").
  test("a tab with no agent: Terminal and ctrl-` open its focused terminal, else its first", () => {
    fake.spaces[0].tabs.forEach((x) => {
      x.active = x.id === "tb-sh";
    });
    const zsh = {
      key: "zsh",
      name: "zsh",
      icon: "icons/zsh.svg",
      tint: true,
      agent: false,
      shell: true,
    };
    const pane = (p, terminal, focused) => ({
      pane: p,
      terminal,
      tab: "tb-sh",
      title: "",
      cwd: "/w/app",
      branch: "main",
      status: null,
      app: null,
      program: zsh,
      focused,
      zoomed: false,
      movable: true,
    });
    fake.panes = [
      {
        pane: "p-m",
        terminal: null,
        mod: "bakery",
        tab: "tb-sh",
        title: "Bakery",
        focused: false,
      },
      pane("p-s1", "s1", false),
      pane("p-s2", "s2", true),
      { ...pane("p-x", "t1", true), tab: "tb-t1" },
    ];
    const top = new TopView();
    const el = shellTop().render(fakeCx());
    assert.ok(byId(el, "terminal"), "the button shows");
    byId(el, "terminal")._h.on_click({}, fakeCx());
    assert.deepEqual(
      log.overlays.at(-1).layout.children[1].content,
      { terminal: "s2" },
      "the button: the focused pane",
    );
    fake.shared["bakery.terminal"] = null;
    top.command("terminal");
    assert.deepEqual(
      log.overlays.at(-1).layout.children[1].content,
      { terminal: "s2" },
      "ctrl-`: the same terminal",
    );
    fake.shared["bakery.terminal"] = null;
    fake.panes[2].focused = false;
    top.command("terminal");
    assert.deepEqual(
      log.overlays.at(-1).layout.children[1].content,
      { terminal: "s1" },
      "none focused: the first terminal pane",
    );
    assert.deepEqual(log.overlays.at(-1).layout.children[0].content.props, {
      view: "chat.termbar",
      terminal: "s1",
      name: "zsh",
    });
  });
});

describe("remote", () => {
  test("machineOf: only one level, m/tN, with or without hc:", () => {
    assert.equal(machineOf("box/t7"), "box");
    assert.equal(machineOf("hc:box/t7"), "box");
    assert.equal(machineOf("t7"), null);
    assert.equal(machineOf("a/b/t7"), null);
    assert.equal(machineOf(null), null);
  });
});
