// The Bakery follows a ticket to its next run (Task 24): the run in front ends and its tab closes, so the ticket's
// page shows and waits; the ticket's next run terminal then shows its chat. Nothing moves when the person is
// elsewhere, leaves the page first, or the run is not one of this app's run terminals.
import { expect, setSystemTime, test } from "bun:test";
import {
  agent,
  chatLogOf,
  fake,
  log,
  seedChatLog,
  seedFeed,
  space,
  useBakery,
} from "../fixtures/bakery";

const { get } = await import("../../mods/bakers/core/registry.js");
const { activeTab, setTabView, showAgent, showScreen, showTab } = await import(
  "../../mods/bakers/shell/state.js"
);
const { openDetail } = await import("../../mods/bakers/ticket/state.js");

useBakery();

const row = (id: string) => ({
  identifier: id,
  uuid: `u-${id}`,
  title: `T ${id}`,
  state: "working",
  project: { id: "pr1", name: "App" },
  labels: [],
  frozen: false,
  changed: 1,
  branch: null,
  attention: null,
  run: null,
});
const tab = (id: string, active = false) => ({ id, name: id, named: true, active, panes: 1 });
const live = (address: string, labels: Record<string, string> = { "bakers.ticket": "APP-1" }) => ({
  address,
  state: "live",
  status: "working",
  labels,
});

// The plan run t1 of APP-1 in front, as its chat; a shell tab tbo (terminal t5) beside it.
function world(screen = "chat", labels?: Record<string, string>, run = "t1") {
  seedFeed("mine", { at: Date.now(), rows: [row("APP-1"), row("APP-2")], error: null });
  fake.spaces = [space("sp1", { tabs: [tab(`tb-${run}`, true), tab("tbo")] })];
  fake.agents = [agent(run, "working")];
  fake.panes = [
    { terminal: run, tab: `tb-${run}` },
    { terminal: "t5", tab: "tbo" },
  ];
  fake.terminals = [live(run, labels), { address: "t5", state: "live", labels: {} }];
  fake.shared["bakery.screen"] = screen;
}
// The run ends: its terminal, agent and tab go, and Herdr selects the other tab.
function close(address = "t1") {
  fake.terminals = fake.terminals.filter((t: any) => t.address !== address);
  fake.agents = fake.agents.filter((a: any) => a.address !== address);
  fake.panes = fake.panes.filter((p: any) => p.terminal !== address);
  fake.spaces = [space("sp1", { tabs: [tab("tbo", true)] })];
}
// The next run starts, in a tab of its own.
function next(address = "t2") {
  fake.terminals = [...fake.terminals, live(address)];
  fake.agents = [...fake.agents, agent(address, "working")];
}
const owner: any = {};
// The two tasks run on timers of their own that drift apart, so either may fire first in a tick.
let shellFirst = false;
const tick = () => {
  const ids = shellFirst ? ["shell.screen", "ticket.focus"] : ["ticket.focus", "shell.screen"];
  for (const id of ids) get("bakery.task", id).run(null, owner);
};
const detail = () => fake.shared["bakers.detail"];
const follow = () => fake.shared["bakers.follow"];
const screen = () => fake.shared["bakery.screen"];
const focusedOn = (address: string) =>
  log.run.some(([n, a]: any) => n === "agent.focus" && a.terminal === address);

function start(screenName = "chat", labels?: Record<string, string>, run = "t1") {
  for (const k of Object.keys(owner)) delete owner[k];
  world(screenName, labels, run);
  tick(); // the shell settles on the run's tab
  tick(); // the run is in front
}

test("the run in front ends: the ticket's page shows, then the next run's chat", () => {
  start();
  close();
  tick();
  expect(detail()).toMatchObject({ identifier: "APP-1", tab: "ticket" });
  expect(screen()).toBe("ticket");
  expect(follow()).toMatchObject({ identifier: "APP-1", after: "t1" });
  tick(); // the shell's sync for the tab Herdr selected does not take the page away
  expect(screen()).toBe("ticket");
  next();
  tick();
  expect(focusedOn("t2")).toBe(true);
  expect(log.run.some(([n, a]: any) => n === "tab.select" && a.id === "tb-t2")).toBe(true);
  expect(screen()).toBe("chat");
  expect(detail()).toMatchObject({ identifier: "APP-1", tab: "run" });
  expect(follow()).toBe(null);
});

test("the same with the run shown as its terminal and from the ticket page's Run tab", () => {
  start("tab");
  close();
  tick();
  expect(screen()).toBe("ticket");
  expect(follow()).toMatchObject({ identifier: "APP-1", after: "t1" });
  next();
  tick();
  expect(focusedOn("t2")).toBe(true);

  fake.shared = {};
  log.run.length = 0;
  start();
  openDetail(row("APP-1") as any, "run");
  tick();
  close();
  tick();
  expect(detail()).toMatchObject({ identifier: "APP-1", tab: "ticket" });
  next();
  tick();
  expect(focusedOn("t2")).toBe(true);
  expect(follow()).toBe(null);
});

test("a run that ends while the person looks elsewhere moves nothing", () => {
  for (const elsewhere of [
    () => showScreen("overview"), // Tickets
    () => showScreen("asks"),
    () => openDetail(row("APP-2") as any, "ticket"), // another ticket
    () => {
      // another tab
      fake.spaces = [space("sp1", { tabs: [tab("tb-t1"), tab("tbo", true)] })];
    },
  ]) {
    fake.shared = {};
    start();
    elsewhere();
    tick();
    const before = detail();
    close();
    tick(); // the shell still shows the tab Herdr selected, as it does for any tab change
    expect(follow() ?? null).toBe(null);
    expect(detail()).toEqual(before);
    expect(screen()).not.toBe("ticket");
  }
});

// With the shell's timer first in that tick, its legacy tab sync replaces Tickets anyway: the click is lost either way.
test("the person opens Tickets within the tick the run ends in, the follow's timer first: nothing moves", () => {
  start();
  close();
  showScreen("overview");
  tick();
  expect(follow() ?? null).toBe(null);
  expect(detail() ?? null).toBe(null);
});

test("leaving the ticket's page before the next run starts ends the wait", () => {
  for (const leave of [
    () => showScreen("overview"),
    () => openDetail(row("APP-2") as any, "ticket"),
    () => {
      // another Herdr tab, picked in Herdr itself: the tab under the page changes, its tab stays open
      fake.spaces = [space("sp1", { tabs: [tab("tbo"), tab("tbx", true)] })];
      fake.panes = [...fake.panes, { terminal: "t6", tab: "tbx" }];
    },
  ]) {
    fake.shared = {};
    log.run.length = 0;
    start();
    close();
    tick();
    expect(follow()).toBeTruthy();
    leave();
    tick();
    expect(follow()).toBe(null);
    next();
    tick();
    expect(focusedOn("t2")).toBe(false);
  }
});

test("a terminal without the bakers.ticket label, or a herdr CLI run's log, never follows", () => {
  start("chat", {});
  close();
  tick();
  expect(follow() ?? null).toBe(null);
  expect(screen()).not.toBe("ticket");

  fake.shared = {};
  world();
  // The chat shows a herdr CLI run's log (no terminal here), with t1 an unrelated tab under it.
  seedChatLog({ identifier: "APP-1", path: "/h/s.jsonl", title: "T", why: "" });
  for (const k of Object.keys(owner)) delete owner[k];
  tick();
  tick();
  close();
  tick();
  expect(follow() ?? null).toBe(null);
  expect(detail() ?? null).toBe(null);
});

test("the old run's address never counts as the next run", () => {
  start();
  close();
  tick();
  // A connected machine comes back: the same address is live again.
  fake.terminals = [...fake.terminals, live("t1")];
  fake.agents = [...fake.agents, agent("t1", "working")];
  tick();
  expect(focusedOn("t1")).toBe(false);
  expect(follow()).toMatchObject({ after: "t1" });
  expect(screen()).toBe("ticket");
  // The ticket's real next run, listed after the old address, still takes over.
  next();
  tick();
  expect(focusedOn("t2")).toBe(true);
  expect(follow()).toBe(null);
});

test("the wait holds on the ticket's Run tab (an ended run's log), not on its Ask tab", () => {
  for (const tabName of ["run", "ask"]) {
    fake.shared = {};
    log.run.length = 0;
    start();
    close();
    tick();
    expect(follow()).toBeTruthy();
    if (tabName === "run") {
      // The Run tab of a ticket whose run left only a log: the chat shows the log.
      seedChatLog({ identifier: "APP-1", path: "/h/s.jsonl", title: "T", why: "" });
      fake.shared["bakers.detail"] = { ...detail(), tab: "run" };
      showScreen("chat");
    } else openDetail(row("APP-1") as any, "ask");
    tick();
    next();
    tick();
    expect(focusedOn("t2")).toBe(tabName === "run");
    expect(follow() ?? null).toBe(null);
    if (tabName === "run") {
      expect(screen()).toBe("chat");
      expect(detail()).toMatchObject({ identifier: "APP-1", tab: "run" });
      expect(chatLogOf() ?? null).toBe(null);
    } else expect(screen()).toBe("asks");
  }
});

// Herdr drops a run's terminal (core) and its agent, pane and tab (client model) in any order, ticks apart or at once.
const dropTerminal = () => {
  fake.terminals = fake.terminals.filter((t: any) => t.address !== "t1");
};
const dropAgent = () => {
  fake.agents = fake.agents.filter((a: any) => a.address !== "t1");
};
const dropPane = () => {
  fake.panes = fake.panes.filter((p: any) => p.terminal !== "t1");
};
const selectOther = () => {
  fake.spaces = [space("sp1", { tabs: [tab("tbo", true)] })];
};
const orders: Record<string, (() => void)[][]> = {
  "terminal, then pane and tab": [
    [dropTerminal, dropAgent],
    [dropPane, selectOther],
  ],
  "terminal, then pane and tab ticks later": [
    [dropTerminal, dropAgent],
    [],
    [],
    [dropPane, selectOther],
  ],
  "terminal, then agent, then pane and tab": [[dropTerminal], [dropAgent], [dropPane, selectOther]],
  "pane and tab, then terminal": [[dropPane, dropAgent, selectOther], [dropTerminal]],
  "pane and tab, then terminal ticks later": [
    [dropPane, dropAgent, selectOther],
    [],
    [],
    [dropTerminal],
  ],
  "pane, then tab, then terminal": [[dropPane, dropAgent], [selectOther], [dropTerminal]],
  "all in one tick": [[dropTerminal, dropAgent, dropPane, selectOther]],
};

test("the follow survives either exit order, with either timer first", () => {
  for (const sf of [false, true])
    for (const [name, steps] of Object.entries(orders)) {
      fake.shared = {};
      log.run.length = 0;
      shellFirst = sf;
      start();
      const at = `${name}${sf ? ", shell first" : ""}`;
      const stops = steps.findIndex((step) => step.includes(dropTerminal));
      for (const [i, step] of steps.entries()) {
        for (const f of step) f();
        tick();
        // The pane closing first only arms the follow; the terminal stopping starts it.
        if (i < stops) expect([at, follow() ?? null]).toEqual([at, null]);
        if (i === stops)
          expect([at, follow()]).toMatchObject([at, { identifier: "APP-1", after: "t1" }]);
      }
      tick();
      expect([at, screen()]).toEqual([at, "ticket"]);
      expect([at, detail()]).toMatchObject([at, { identifier: "APP-1", tab: "ticket" }]);
      expect([at, follow()]).toMatchObject([at, { identifier: "APP-1", after: "t1" }]);
      next();
      tick();
      expect([at, focusedOn("t2"), screen()]).toEqual([at, true, "chat"]);
      expect([at, follow()]).toEqual([at, null]);
    }
  shellFirst = false;
});

// A click on the Run tab of a ticket whose run left only a log: the lookup (`ls -t ...`) takes a moment.
function clickRun() {
  let found: (v: unknown) => void = () => {};
  fake.exec = () => new Promise((r) => (found = r));
  openDetail({ ...row("APP-1"), branch: "feat/x" } as any, "run");
  return () => found({ code: 0, stdout: "/home/test/x/s.jsonl\n", stderr: "" });
}
const settle = () => new Promise((r) => setTimeout(r, 0));

test("a click on the Run tab during the wait keeps it while the run's log is looked up", async () => {
  start();
  close();
  tick();
  expect(follow()).toBeTruthy();
  const found = clickRun();
  tick(); // the owner's tick lands during the lookup
  expect(follow()).toBeTruthy();
  found();
  await settle();
  expect(screen()).toBe("chat");
  tick();
  next();
  tick();
  expect(focusedOn("t2")).toBe(true);
  expect(screen()).toBe("chat");
  expect(follow()).toBe(null);
});

test("leaving the Run tab ends the wait at the next tick: no jump when the next run starts", async () => {
  for (const leave of [
    () => showTab(tab("tbo", true) as any), // another Herdr tab, from the sidebar
    () => {
      // another agent's chat, from the sidebar
      fake.agents = [...fake.agents, agent("t9", "idle")];
      showAgent("t9");
    },
    () => openDetail(row("APP-2") as any, "ticket"),
    () => showScreen("overview"),
    () => showScreen("asks"),
  ]) {
    fake.shared = {};
    log.run.length = 0;
    start();
    close();
    tick();
    clickRun()();
    await settle();
    tick();
    expect(follow()).toBeTruthy();
    leave();
    tick();
    expect(follow()).toBe(null);
    next();
    tick();
    expect(focusedOn("t2")).toBe(false);
  }
});

test("a list that loses the run for a tick (Herdr reconnecting, a machine offline) moves nothing", () => {
  const cases: [string, string, () => void][] = [
    ["no terminals", "t1", () => (fake.terminals = [])],
    [
      "the run's machine drops out",
      "box/t7",
      () => (fake.terminals = fake.terminals.filter((t: any) => !t.address.startsWith("box/"))),
    ],
    ["no panes", "t1", () => (fake.panes = [])],
  ];
  for (const sf of [false, true])
    for (const [name, run, drop] of cases) {
      fake.shared = {};
      log.run.length = 0;
      shellFirst = sf;
      start("chat", undefined, run);
      const { terminals, panes } = fake;
      drop();
      tick();
      fake.terminals = terminals;
      fake.panes = panes;
      tick();
      const at = `${name}${sf ? ", shell first" : ""}`;
      expect([at, follow() ?? null, detail() ?? null, screen()]).toEqual([at, null, null, "chat"]);
      // The watch is intact: the run's real end (its terminal exits) still follows.
      fake.terminals = fake.terminals.map((t: any) =>
        t.address === run ? { ...t, state: "exited" } : t,
      );
      tick();
      expect([at, follow()]).toMatchObject([at, { identifier: "APP-1", after: run }]);
    }
  shellFirst = false;
});

test("a run that ends while Herdr reconnects still follows once the list is back", () => {
  start();
  const { terminals } = fake;
  fake.terminals = [];
  tick();
  fake.terminals = terminals.map((t: any) => (t.address === "t1" ? { ...t, state: "exited" } : t));
  tick();
  expect(follow()).toMatchObject({ identifier: "APP-1", after: "t1" });
});

// The pane goes and Herdr selects the other tab: "Send back" (terminal.park), or the run's exit with its pane first.
const paneGoes = () => {
  dropPane();
  dropAgent();
  selectOther();
};

test("Send back (terminal.park): no follow, the screen stays where Herdr put it", () => {
  const t0 = Date.now();
  try {
    start();
    paneGoes();
    for (const ms of [0, 300, 1000, 2000, 2500]) {
      setSystemTime(new Date(t0 + ms));
      tick();
    }
    expect(follow() ?? null).toBe(null);
    expect(detail() ?? null).toBe(null);
    expect(screen()).toBe("tab"); // tbo, the tab Herdr selected
    // The parked run ends much later, out of sight: still nothing.
    setSystemTime(new Date(t0 + 60_000));
    dropTerminal();
    tick();
    expect(follow() ?? null).toBe(null);
    expect(screen()).toBe("tab");
  } finally {
    setSystemTime();
  }
});

test("the pane closes first: the follow starts when the terminal stops within 2 s, not later", () => {
  const t0 = Date.now();
  try {
    for (const [ms, follows] of [
      [1000, true],
      [2100, false],
    ] as const) {
      fake.shared = {};
      log.run.length = 0;
      setSystemTime(new Date(t0));
      start();
      paneGoes();
      tick();
      expect(follow() ?? null).toBe(null);
      setSystemTime(new Date(t0 + ms));
      tick(); // the terminal still live
      dropTerminal();
      tick();
      expect([ms, Boolean(follow())]).toEqual([ms, follows]);
      expect([ms, screen()]).toEqual([ms, follows ? "ticket" : "tab"]);
    }
  } finally {
    setSystemTime();
  }
});

test("the person's own view switch (ctrl-`) on the ticket page during the wait is not undone", () => {
  start();
  // Herdr selects tbo, a tab with one agent (t5): the page shows over its chat.
  fake.agents = [...fake.agents, agent("t5", "idle", { tab: "tbo" })];
  close();
  tick();
  expect(screen()).toBe("ticket");
  setTabView(activeTab() as any, "terminal");
  tick();
  expect(screen()).toBe("tab");
  expect(follow() ?? null).toBe(null);
  next();
  tick();
  expect(focusedOn("t2")).toBe(false);
});

test("an agent starting in the tab under the page keeps the person on the Run tab", async () => {
  for (const sf of [false, true]) {
    fake.shared = {};
    log.run.length = 0;
    start();
    close();
    tick();
    clickRun()();
    await settle();
    shellFirst = sf;
    tick();
    fake.agents = [...fake.agents, agent("t5", "working", { tab: "tbo" })];
    tick();
    tick();
    expect([sf, detail()?.tab, screen(), (chatLogOf() as any)?.identifier]).toEqual([
      sf,
      "run",
      "chat",
      "APP-1",
    ]);
    expect([sf, Boolean(follow())]).toEqual([sf, true]);
    next();
    tick();
    expect([sf, focusedOn("t2")]).toEqual([sf, true]);
    shellFirst = false;
  }
});

test("a person who leaves the page before the next run's tab appears is not pulled back to it", () => {
  for (const [name, leave] of [
    ["stays", null],
    ["Tickets", () => showScreen("overview")],
    ["another ticket", () => openDetail(row("APP-2") as any, "ticket")],
    ["another tab", () => showTab(tab("tbo", true) as any)],
  ] as const) {
    fake.shared = {};
    log.run.length = 0;
    start();
    close();
    tick();
    // The next run starts without a tab: the follow hands it to the pending focus (terminal.keep gives it one).
    fake.terminals = [...fake.terminals, live("t2")];
    fake.agents = [...fake.agents, agent("t2", "working", { tab: null })];
    tick();
    expect([name, fake.shared["bakers.pendingFocus"]]).toMatchObject([name, { address: "t2" }]);
    leave?.();
    tick();
    fake.agents = fake.agents.map((a: any) => (a.address === "t2" ? agent("t2", "working") : a));
    tick();
    expect([name, focusedOn("t2")]).toEqual([name, !leave]);
    expect([name, fake.shared["bakers.pendingFocus"] ?? null]).toEqual([name, null]);
  }
});

test("a tab the person picks while the closed pane arms the watch disarms it: no follow when the terminal stops", () => {
  const t0 = Date.now();
  try {
    for (const sf of [false, true]) {
      fake.shared = {};
      log.run.length = 0;
      shellFirst = sf;
      setSystemTime(new Date(t0));
      start();
      paneGoes(); // Herdr selects tbo
      tick();
      setSystemTime(new Date(t0 + 500));
      // The person picks another agent's tab, tbx.
      fake.spaces = [space("sp1", { tabs: [tab("tbo"), tab("tbx", true)] })];
      fake.agents = [...fake.agents, agent("t6", "working", { tab: "tbx" })];
      fake.panes = [...fake.panes, { terminal: "t6", tab: "tbx" }];
      fake.terminals = [...fake.terminals, live("t6", {})];
      tick();
      setSystemTime(new Date(t0 + 1000));
      dropTerminal();
      tick();
      expect([sf, follow() ?? null, detail() ?? null, screen()]).toEqual([sf, null, null, "chat"]);
    }
  } finally {
    shellFirst = false;
    setSystemTime();
  }
});

test("with the chat view off (Task 26): the run's terminal ends, the page shows, then the next run's terminal", () => {
  fake.shared["bakery.config"] = { file: { experimental_chat: false }, bad: false, text: "{}" };
  start("tab");
  expect(screen()).toBe("tab");
  close();
  tick();
  expect(detail()).toMatchObject({ identifier: "APP-1", tab: "ticket" });
  expect(screen()).toBe("ticket");
  next();
  tick();
  expect(focusedOn("t2")).toBe(true);
  expect(screen()).toBe("tab");
  expect(detail()).toMatchObject({ identifier: "APP-1", tab: "run" });
});
