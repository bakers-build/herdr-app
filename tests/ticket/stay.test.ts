// The Bakery stays where the person is when Herdr panes start or close (Task 27). A run that starts gets its tab
// through terminal.keep, which also makes that tab Herdr's active one; closing the active tab makes Herdr select a
// neighbour. On Tickets, Asks or a ticket page nothing moves; in a run's chat or terminal a run tab Herdr selected on
// its own is selected back. The person's own picks (Herdr keys, cmd-T) and the Bakery's own (Run, tab pills, the
// follow's takeover) still show their tab.
import { expect, test } from "bun:test";
import {
  agent,
  fake,
  fakeCx,
  log,
  seedChatLog,
  seedFeed,
  space,
  useBakery,
} from "../fixtures/bakery";

const { get } = await import("../../mods/bakers/core/registry.js");
const { activeTab, currentAgent, openTab, showAgent, showScreen, showSpace, showTab, startBakery } =
  await import("../../mods/bakers/shell/state.js");
const { openDetail } = await import("../../mods/bakers/ticket/state.js");
const { props } = await import("herdr");
const { TicketHead } = await import("../../mods/bakers/ticket/view/head.js");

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
const tab = (id: string, active = false) => ({
  id,
  name: id,
  named: true,
  active,
  panes: 1,
});
const run = (address: string, ticket: string) => ({
  address,
  state: "live",
  status: "working",
  labels: { "bakers.ticket": ticket },
});
const tabs = (ids: string[], active: string) => [
  space("sp1", { tabs: ids.map((id) => tab(id, id === active)) }),
];

// Run t1 of APP-1 in tab tb-t1 (active), a shell tab tbo (terminal t5).
function world(screen: string) {
  seedFeed("mine", {
    at: Date.now(),
    rows: [row("APP-1"), row("APP-2")],
    error: null,
  });
  fake.spaces = tabs(["tb-t1", "tbo"], "tb-t1");
  fake.agents = [agent("t1", "working")];
  fake.panes = [
    { terminal: "t1", tab: "tb-t1" },
    { terminal: "t5", tab: "tbo" },
  ];
  fake.terminals = [run("t1", "APP-1"), { address: "t5", state: "live", labels: {} }];
  fake.shared["bakery.screen"] = screen;
  // A's run shown as its terminal: its tab's Chat | Terminal switch on Terminal.
  if (screen === "tab") fake.shared["bakery.tab.view"] = { "tb-t1": "terminal" };
}

// Herdr events.
// A conductor run starts: terminal.keep gives it a tab and makes that tab active.
function runStarts(address = "t2", ticket = "APP-2") {
  fake.terminals = [...fake.terminals, run(address, ticket)];
  fake.agents = [...fake.agents, agent(address, "working")];
  fake.panes = [...fake.panes, { terminal: address, tab: `tb-${address}` }];
  const ids = fake.spaces[0].tabs.map((t: any) => t.id);
  fake.spaces = tabs([...ids, `tb-${address}`], `tb-${address}`);
}
// Herdr applies a tab.select the Bakery sent.
function applySelect() {
  const sel = log.run.filter(([n]: any) => n === "tab.select").at(-1);
  if (!sel) return;
  const ids = fake.spaces[0].tabs.map((t: any) => t.id);
  fake.spaces = tabs(ids, (sel[1] as any).id);
}

const owner: any = {};
let shellFirst = false;
const tick = () => {
  const ids = shellFirst ? ["shell.screen", "ticket.focus"] : ["ticket.focus", "shell.screen"];
  for (const id of ids) get("bakery.task", id).run(null, owner);
};
const screen = () => fake.shared["bakery.screen"];
const detail = () => fake.shared["bakers.detail"] ?? null;
const selects = () => log.run.filter(([n]: any) => n === "tab.select").map(([, a]: any) => a.id);
const focusedOn = (address: string) =>
  log.run.some(([n, a]: any) => n === "agent.focus" && a.terminal === address);

function start(screenName: string) {
  for (const k of Object.keys(owner)) delete owner[k];
  fake.shared = {};
  log.run.length = 0;
  world(screenName);
  tick();
  tick();
}

// Each: what Herdr does; `before`, what was so before the person went to the place.
const events: Record<string, { before?: () => void; happen: () => void }> = {
  "a run starts and Herdr makes its new tab active": {
    happen: () => runStarts(),
  },
  "a background tab closes": {
    happen: () => {
      fake.panes = fake.panes.filter((p: any) => p.tab !== "tbo");
      fake.spaces = tabs(["tb-t1"], "tb-t1");
    },
  },
  "the active tab closes and Herdr selects a neighbour": {
    happen: () => {
      fake.agents = [];
      fake.panes = fake.panes.filter((p: any) => p.tab !== "tb-t1");
      fake.terminals = fake.terminals.filter((t: any) => t.address !== "t1");
      fake.spaces = tabs(["tbo"], "tbo");
    },
  },
  "the agent in the active tab stops": {
    happen: () => {
      fake.agents = [];
    },
  },
  "an agent starts in the active tab": {
    before: () => {
      fake.spaces = tabs(["tb-t1", "tbo"], "tbo"); // the person was on tbo's terminal
      tick();
    },
    happen: () => {
      fake.agents = [...fake.agents, agent("t5", "working", { tab: "tbo" })];
    },
  },
};

test("on Tickets, Asks or a ticket page, panes that start or close move nothing", () => {
  const places: Record<string, () => void> = {
    Tickets: () => showScreen("overview"),
    Asks: () => showScreen("asks"),
    "a ticket page": () => openDetail(row("APP-2") as any, "ticket"),
    "a ticket page of the run in front": () => openDetail(row("APP-1") as any, "ticket"),
  };
  for (const sf of [false, true])
    for (const [place, go] of Object.entries(places))
      for (const [name, { before: was, happen }] of Object.entries(events)) {
        const at = `${place}, ${name}${sf ? ", shell first" : ""}`;
        shellFirst = sf;
        start("chat");
        was?.();
        go();
        tick();
        const before = { screen: screen(), detail: detail() };
        log.run.length = 0;
        happen();
        tick();
        tick();
        expect([at, screen(), detail()]).toEqual([at, before.screen, before.detail]);
        expect([at, selects()]).toEqual([at, []]);
        expect([at, log.run.filter(([n]: any) => n === "layout.select")]).toEqual([at, []]);
      }
  shellFirst = false;
});

test("in run A's chat or terminal, another run's tab that Herdr selects on its own is selected back", () => {
  for (const sf of [false, true])
    for (const shown of ["chat", "tab"]) {
      const at = `${shown}${sf ? ", shell first" : ""}`;
      shellFirst = sf;
      start(shown);
      const agentBefore = fake.shared["bakery.agent"] ?? null;
      log.run.length = 0;
      runStarts();
      tick();
      expect([at, selects()]).toEqual([at, ["tb-t1"]]);
      expect([at, screen()]).toEqual([at, shown]);
      tick(); // Herdr has not applied the select yet: still not the person's pick
      expect([at, screen(), selects()]).toEqual([at, shown, ["tb-t1", "tb-t1"]]);
      applySelect();
      log.run.length = 0;
      tick();
      tick();
      expect([at, selects()]).toEqual([at, []]);
      expect([at, screen(), fake.shared["bakery.agent"] ?? null]).toEqual([at, shown, agentBefore]);
      expect([at, log.run.filter(([n]: any) => n === "layout.select")]).toEqual([at, []]);
      expect([at, fake.shared["bakers.follow"] ?? null]).toEqual([at, null]);
      // The run's tab, picked later by the person (cmd-3), shows.
      fake.spaces = tabs(["tb-t1", "tbo", "tb-t2"], "tb-t2");
      tick();
      expect([at, screen(), selects()]).toEqual([at, "chat", []]);
    }
  shellFirst = false;
});

test("a run's tab Herdr opens in another space: the person's space and tab are selected again", () => {
  start("chat");
  fake.terminals = [...fake.terminals, run("t2", "APP-2")];
  fake.panes = [...fake.panes, { terminal: "t2", tab: "tb-t2" }];
  fake.spaces = [
    space("sp1", { active: false, tabs: [tab("tb-t1", true), tab("tbo")] }),
    space("sp2", { tabs: [tab("tb-t2", true)] }),
  ];
  tick();
  expect(log.run.filter(([n]: any) => n === "space.select" || n === "tab.select")).toEqual([
    ["space.select", { id: "sp1" }],
    ["tab.select", { id: "tb-t1" }],
  ]);
  expect(screen()).toBe("chat");
});

test("in run A's chat, the person's own tab pick (cmd-1..9) and a new shell tab (cmd-T) show", () => {
  start("chat");
  fake.spaces = tabs(["tb-t1", "tbo"], "tbo"); // cmd-2
  tick();
  expect(screen()).toBe("tab");
  expect(selects()).toEqual([]);

  start("chat");
  fake.panes = [...fake.panes, { terminal: "t9", tab: "tbn" }];
  fake.terminals = [...fake.terminals, { address: "t9", state: "live", labels: {} }];
  fake.spaces = tabs(["tb-t1", "tbo", "tbn"], "tbn"); // cmd-T
  tick();
  expect(screen()).toBe("tab");
  expect(selects()).toEqual([]);

  // The tab the person looked at closes while a run starts: Herdr's pick, the run's tab, shows.
  start("chat");
  fake.spaces = tabs(["tb-t1", "tbo"], "tbo");
  tick();
  fake.panes = fake.panes.filter((p: any) => p.tab !== "tbo");
  runStarts();
  fake.spaces = tabs(["tb-t1", "tb-t2"], "tb-t2");
  tick();
  expect(screen()).toBe("chat");
  expect(selects()).toEqual([]);
});

test("the Bakery's own picks show their tab: the Run button, a tab pill, the switcher's pending focus", () => {
  // The Run button on APP-2, whose run has no tab yet: terminal.keep gives it one, which Herdr makes active.
  start("chat");
  fake.terminals = [...fake.terminals, run("t2", "APP-2")];
  fake.agents = [...fake.agents, agent("t2", "working", { tab: null })];
  const row2 = { ...row("APP-2"), terminal: { address: "t2" } };
  openDetail(row2 as any, "run");
  expect(log.run.some(([n, a]: any) => n === "terminal.keep" && a.terminal === "t2")).toBe(true);
  fake.agents = fake.agents.map((a: any) => (a.address === "t2" ? agent("t2", "working") : a));
  fake.panes = [...fake.panes, { terminal: "t2", tab: "tb-t2" }];
  fake.spaces = tabs(["tb-t1", "tbo", "tb-t2"], "tb-t2");
  shellFirst = true;
  tick();
  shellFirst = false;
  tick();
  expect(selects().includes("tb-t1")).toBe(false);
  expect(focusedOn("t2")).toBe(true);
  expect(screen()).toBe("chat");

  // A run's tab that appeared a moment ago, shown on purpose (a tab pill, showAgent) before the shell saw it.
  for (const pick of [() => showTab(tab("tb-t2", true) as any), () => showAgent("t2")]) {
    start("chat");
    runStarts();
    fake.spaces = tabs(["tb-t1", "tbo", "tb-t2"], "tb-t1");
    pick();
    fake.spaces = tabs(["tb-t1", "tbo", "tb-t2"], "tb-t2");
    tick();
    tick();
    expect(selects().filter((id: string) => id === "tb-t1")).toEqual([]);
    expect(screen()).toBe("chat");
  }

  // The switcher's landing on a run without a tab: terminal.keep and the pending focus.
  start("chat");
  fake.terminals = [...fake.terminals, run("t2", "APP-2")];
  fake.shared["bakers.pendingFocus"] = { address: "t2", at: Date.now() };
  runStarts();
  fake.terminals = fake.terminals.slice(0, -1); // listed once
  shellFirst = true;
  tick();
  shellFirst = false;
  tick();
  expect(selects().includes("tb-t1")).toBe(false);
  expect(focusedOn("t2")).toBe(true);
  expect(screen()).toBe("chat");
});

test("the follow (Task 24): run A ends in its chat, the page shows, then the next run, whose tab Herdr selects itself", () => {
  for (const sf of [false, true]) {
    shellFirst = sf;
    start("chat");
    // A ends: its terminal, agent, pane and tab go; Herdr selects tbo.
    fake.terminals = fake.terminals.filter((t: any) => t.address !== "t1");
    fake.agents = [];
    fake.panes = fake.panes.filter((p: any) => p.tab !== "tb-t1");
    fake.spaces = tabs(["tbo"], "tbo");
    tick();
    tick();
    expect([sf, screen(), detail()?.identifier, detail()?.tab]).toEqual([
      sf,
      "ticket",
      "APP-1",
      "ticket",
    ]);
    // Another ticket's run starts meanwhile: the page and the wait stay.
    runStarts("t3", "APP-2");
    tick();
    tick();
    expect([sf, screen(), Boolean(fake.shared["bakers.follow"])]).toEqual([sf, "ticket", true]);
    // APP-1's next run starts; Herdr makes its tab active.
    runStarts("t2", "APP-1");
    tick();
    tick();
    expect([sf, focusedOn("t2"), screen(), detail()?.tab]).toEqual([sf, true, "chat", "run"]);
    expect([sf, fake.shared["bakers.follow"] ?? null]).toEqual([sf, null]);
  }
  shellFirst = false;

  // From Tickets nothing moves when A ends.
  start("chat");
  showScreen("overview");
  tick();
  fake.terminals = fake.terminals.filter((t: any) => t.address !== "t1");
  fake.agents = [];
  fake.panes = fake.panes.filter((p: any) => p.tab !== "tb-t1");
  fake.spaces = tabs(["tbo"], "tbo");
  tick();
  tick();
  runStarts("t2", "APP-1");
  tick();
  expect([screen(), detail(), fake.shared["bakers.follow"] ?? null]).toEqual([
    "overview",
    null,
    null,
  ]);
  expect(focusedOn("t2")).toBe(false);
});

test("the asked-for mark counts only for the tab the Bakery showed: another run's tab is still selected back", () => {
  for (const pick of [
    () => showTab(tab("tbo", true) as any), // a tab pill
    () => showAgent("t1"), // Needs you, the follow's takeover
  ]) {
    start("chat");
    pick();
    if (selects().length) applySelect();
    tick();
    const shown = screen();
    log.run.length = 0;
    const back = activeTabId();
    runStarts(); // within 3 s of the pick
    tick();
    expect(selects()).toEqual([back]);
    expect(screen()).toBe(shown);
  }
});
const activeTabId = () => fake.spaces[0].tabs.find((t: any) => t.active).id;

test("the person's own tab actions show their tab from Tickets and Asks; Herdr's picks and runs move nothing", () => {
  const places: Record<string, () => void> = {
    Tickets: () => showScreen("overview"),
    Asks: () => showScreen("asks"),
    "a ticket page": () => openDetail(row("APP-2") as any, "ticket"),
  };
  const actions: Record<string, { happen: () => void; shows: string }> = {
    "cmd-2, Ctrl+Shift+Tab or Herdr's tab UI picks an existing tab": {
      happen: () => {
        fake.spaces = tabs(["tb-t1", "tbo"], "tbo");
      },
      shows: "tab",
    },
    "the sidebar's New tab (cmd-T, the top bar's +): a new shell tab": {
      happen: () => {
        fake.panes = [...fake.panes, { terminal: "t9", tab: "tbn" }];
        fake.terminals = [...fake.terminals, { address: "t9", state: "live", labels: {} }];
        fake.spaces = tabs(["tb-t1", "tbo", "tbn"], "tbn");
      },
      shows: "tab",
    },
    "the Bakery's Run on a run without a tab (pending focus)": {
      happen: () => {
        fake.shared["bakers.pendingFocus"] = { address: "t2", at: Date.now() };
        runStarts("t2", "APP-2");
      },
      shows: "chat",
    },
  };
  for (const sf of [false, true])
    for (const [place, go] of Object.entries(places))
      for (const [name, { happen, shows }] of Object.entries(actions)) {
        const at = `${place}, ${name}${sf ? ", shell first" : ""}`;
        shellFirst = sf;
        start("chat");
        go();
        tick();
        log.run.length = 0;
        happen();
        tick();
        tick();
        expect([at, screen()]).toEqual([at, shows]);
        expect([at, selects().filter((id: string) => id === "tb-t1")]).toEqual([at, []]);
      }
  shellFirst = false;
});

test("the ticket page's Run tab keeps its page and head while another run's tab is selected back", () => {
  const realNow = Date.now;
  try {
    for (const sf of [false, true]) {
      shellFirst = sf;
      start("chat");
      fake.shared["bakery.agent"] = "t1";
      fake.shared["bakers.detail"] = {
        identifier: "APP-1",
        project: "pr1",
        tab: "run",
        at: 1,
      };
      tick();
      let clock = 0;
      Date.now = () => realNow() + clock;
      const head = new TicketHead();
      head.init(props(), fakeCx());
      head.heal();
      clock = 2000; // past the head's grace
      head.heal();
      log.run.length = 0;
      runStarts();
      tick();
      expect([sf, selects()]).toEqual([sf, ["tb-t1"]]);
      head.heal(); // the head's 400 ms check, before Herdr applied the select
      expect([sf, detail()?.identifier, detail()?.tab, screen()]).toEqual([
        sf,
        "APP-1",
        "run",
        "chat",
      ]);
      applySelect();
      tick();
      head.heal();
      expect([sf, detail()?.identifier, screen(), fake.shared["bakery.agent"]]).toEqual([
        sf,
        "APP-1",
        "chat",
        "t1",
      ]);
      Date.now = realNow;
    }
  } finally {
    Date.now = realNow;
    shellFirst = false;
  }
});

test("the follow takes over from the Run tab showing the ended run's log when Herdr makes the next run's tab active", () => {
  for (const sf of [false, true]) {
    shellFirst = sf;
    start("chat");
    // A has ended; Herdr selected tbo; the page is on APP-1's Run tab showing A's log.
    fake.spaces = tabs(["tbo"], "tbo");
    fake.agents = [];
    fake.panes = [{ terminal: "t5", tab: "tbo" }];
    fake.terminals = [{ address: "t5", state: "live", labels: {} }];
    tick();
    tick();
    fake.shared["bakers.detail"] = {
      identifier: "APP-1",
      project: "pr1",
      tab: "run",
      at: 1,
    };
    seedChatLog({ identifier: "APP-1" });
    fake.shared["bakery.screen"] = "chat";
    tick();
    fake.shared["bakers.follow"] = {
      identifier: "APP-1",
      after: "t1",
      at: Date.now(),
      tab: "tbo",
      agents: 0,
    };
    tick();
    expect([sf, Boolean(fake.shared["bakers.follow"])]).toEqual([sf, true]);
    // Another ticket's run starts: the wait holds, the log stays.
    runStarts("t3", "APP-2");
    tick();
    applySelect();
    tick();
    expect([sf, Boolean(fake.shared["bakers.follow"]), screen(), detail()?.tab]).toEqual([
      sf,
      true,
      "chat",
      "run",
    ]);
    // APP-1's next run starts; Herdr makes its tab active.
    log.run.length = 0;
    runStarts("t2", "APP-1");
    tick();
    tick();
    expect([sf, selects().filter((id: string) => id !== "tb-t2")]).toEqual([sf, []]);
    expect([sf, focusedOn("t2"), screen(), detail()?.tab]).toEqual([sf, true, "chat", "run"]);
    expect([sf, fake.shared["bakers.follow"] ?? null]).toEqual([sf, null]);
  }
  shellFirst = false;
});

// Herdr applies the select back only after the person went elsewhere and one shell tick passed: still not their pick.
test("a select back Herdr applies late moves nothing on Tickets, Asks or a ticket page", () => {
  const places: Record<string, () => void> = {
    Tickets: () => showScreen("overview"),
    Asks: () => showScreen("asks"),
    "a ticket page": () => openDetail(row("APP-2") as any, "ticket"),
  };
  for (const sf of [false, true])
    for (const [place, go] of Object.entries(places)) {
      const at = `${place}${sf ? ", shell first" : ""}`;
      shellFirst = sf;
      start("chat");
      runStarts();
      tick(); // the shell selects tb-t1 back
      expect([at, selects()]).toEqual([at, ["tb-t1"]]);
      go();
      const there = [screen(), detail()?.identifier ?? null];
      tick(); // Herdr has not applied the select yet
      applySelect(); // now it has
      log.run.length = 0;
      tick();
      tick();
      expect([at, screen(), detail()?.identifier ?? null]).toEqual([at, ...there]);
      expect([at, log.run.filter(([n]: any) => n === "layout.select")]).toEqual([at, []]);
      expect([at, fake.shared["bakery.tab.back"] ?? null]).toEqual([at, null]);
    }
  shellFirst = false;
});

test("a select back never sticks: the person's pick, a restart and a select Herdr never applies end it", () => {
  const realNow = Date.now;
  const herdr = () => fake.spaces[0].tabs.find((t: any) => t.active).id;
  const settled = (at: string, id: string, agentId: string | null) => {
    expect([at, herdr(), activeTab()?.id, currentAgent()?.address ?? null]).toEqual([
      at,
      id,
      id,
      agentId,
    ]);
    expect([at, fake.shared["bakery.tab.back"] ?? null]).toEqual([at, null]);
  };
  const picks: Record<string, () => void> = {
    "B's pill": () => showTab(tab("tb-t2", true) as any),
    "B's agent": () => showAgent("t2"),
    "B's tab in its space": () => openTab("sp1", tab("tb-t2", true) as any),
  };
  try {
    for (const [name, pick] of Object.entries(picks)) {
      // The select back applied, then the person picks B before the next tick.
      start("chat");
      runStarts();
      tick();
      applySelect();
      pick();
      fake.spaces = tabs(["tb-t1", "tbo", "tb-t2"], "tb-t2"); // Herdr applies the pick
      tick();
      tick();
      settled(`${name}, after the select back`, "tb-t2", "t2");
      expect([name, screen()]).toEqual([name, "chat"]);
      // The select back never applies; the person picks B.
      start("chat");
      runStarts();
      tick();
      tick();
      log.run.length = 0;
      pick();
      tick();
      tick();
      settled(`${name}, select back not applied`, "tb-t2", "t2");
      expect([name, selects().filter((id: string) => id !== "tb-t2")]).toEqual([name, []]);
    }
    // showSpace is the person's pick too: it ends the select back.
    start("chat");
    runStarts();
    tick();
    showSpace("sp1");
    expect(fake.shared["bakery.tab.back"] ?? null).toBeNull();
    // The Bakery restarts inside the window.
    start("chat");
    runStarts();
    tick();
    startBakery(null, owner, false);
    expect(fake.shared["bakery.tab.back"] ?? null).toBeNull();
    // Herdr never applies the select back: after 2 s the shell gives up and leaves the screen where it is.
    start("chat");
    let clock = 0;
    Date.now = () => realNow() + clock;
    runStarts();
    tick();
    expect(activeTab()?.id).toBe("tb-t1");
    clock = 1900;
    tick();
    expect(selects()).toEqual(["tb-t1", "tb-t1"]);
    expect(activeTab()?.id).toBe("tb-t1");
    clock = 2000;
    expect(activeTab()?.id).toBe("tb-t2"); // never longer than the 2 s
    log.run.length = 0;
    for (let i = 0; i < 5; i++) tick();
    expect(selects()).toEqual([]);
    expect(screen()).toBe("chat");
    settled("given up", "tb-t2", "t2");
  } finally {
    Date.now = realNow;
  }
});

test("the switcher's landing and an Asks card's Open terminal on a run whose tab Herdr opened keep that tab", async () => {
  const { default: Switcher } = await import("../../mods/bakers/ticket/view/switcher.js");
  const { default: Asks } = await import("../../mods/bakers/ask/view/screen.js");
  const picks: Record<string, () => void> = {
    switcher: () => {
      const s: any = new Switcher();
      s.items = [{ r: row("APP-2"), term: { address: "t2" } }];
      s.at = 0;
      s.go();
    },
    asks: () => (new Asks() as any).openTerminal("t2"),
  };
  for (const [name, pick] of Object.entries(picks)) {
    start("chat");
    runStarts(); // Herdr makes the new run's tab active on its own
    log.run.length = 0;
    pick(); // before the shell's next tick the person lands on that run on purpose
    applySelect();
    tick();
    applySelect();
    tick();
    expect([name, selects()]).toEqual([name, ["tb-t2"]]);
    expect([name, screen(), fake.shared["bakery.agent"]]).toEqual([name, "chat", "t2"]);
  }
});
