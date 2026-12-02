// Closing a tab in the Bakery keeps a running run running (Task 25): every live bakers run in the tab is parked
// (terminal.park: its pane goes, it keeps running). A tab.close right after a park can apply first and end the run, so
// once something is parked every other pane of the tab closes by itself (pane.close) and tab.close is never sent.
// The x on a pill, the menu's "Close tab" and the key command bakers.close-tab all do this.
import { expect, setSystemTime, test } from "bun:test";
import { agent, byId, fake, fakeCx, log, seedFeed, space, useBakery } from "../fixtures/bakery";

const { props } = await import("herdr");
const { get } = await import("../../mods/bakers/core/registry.js");
const { dispatch } = await import("../../mods/bakers/shell/state.js");
const { TopView } = await import("../../mods/bakers/shell/view/top.js");
const { act, tabItems } = await import("../../mods/bakers/shell/view/menu.js");

useBakery();

const tab = (id: string, active = false) => ({ id, name: id, named: true, active, panes: 1 });
const run = (address: string, state = "live") => ({
  address,
  state,
  labels: { "bakers.ticket": "APP-1", "bakers.run": "3" },
});
const shell = (address: string) => ({ address, state: "live", labels: {} });
const MOD = { mod: "notes" }; // a mod pane: no terminal

/** Tab tb1 (shown) holds these terminals (or MOD, a mod pane), one pane each; tb2 holds a shell t9. */
function world(items: any[]) {
  const terms = items.filter((t) => t !== MOD);
  fake.spaces = [space("sp1", { tabs: [tab("tb1", true), tab("tb2")] })];
  fake.panes = [
    ...items.map((t) =>
      t === MOD
        ? { pane: "p-mod", terminal: null, mod: "notes", tab: "tb1" }
        : { pane: `p-${t.address}`, terminal: t.address, tab: "tb1" },
    ),
    { pane: "p-t9", terminal: "t9", tab: "tb2" },
  ];
  fake.terminals = [...terms, shell("t9")];
  fake.agents = [agent(terms[0].address, "working", { tab: "tb1" })];
}

const closes = {
  x: () => {
    const v = new TopView();
    v.init(props(), fakeCx());
    byId(v.render(fakeCx()), "close-tb1")._h.on_click({}, { ...fakeCx(), stop_propagation() {} });
  },
  menu: () => {
    const list = fake.spaces[0].tabs;
    const item: any = tabItems(list[0], { list }).find((i: any) => i?.label === "Close tab");
    expect(item).toMatchObject({ label: "Close tab", danger: true });
    act(item);
  },
  key: () => dispatch("close-tab"),
};

const CLOSING = ["terminal.park", "tab.close", "pane.close"];
const ran = () => log.run.filter(([n]: any) => CLOSING.includes(n));
const sorted = (l: any[]) => l.map((e) => JSON.stringify(e)).sort();

for (const [path, close] of Object.entries(closes)) {
  test(`${path}: a tab whose only terminal is a live run parks it and closes nothing`, async () => {
    world([run("t1")]);
    await close();
    expect(ran()).toEqual([["terminal.park", { terminal: "t1" }]]);
  });

  for (const [other, pane] of [
    ["a shell", shell("t2")],
    ["a mod pane", MOD],
  ] as const) {
    test(`${path}: a tab with a live run and ${other} parks the run and closes the other pane, never the tab`, async () => {
      world([run("t1"), pane]);
      await close();
      // Any order: each command touches its own pane.
      expect(sorted(ran())).toEqual(
        sorted([
          ["terminal.park", { terminal: "t1" }],
          ["pane.close", { pane: pane === MOD ? "p-mod" : "p-t2" }],
        ]),
      );
    });
  }

  test(`${path}: a tab with two live runs parks both and closes nothing`, async () => {
    world([run("t1"), run("t3")]);
    await close();
    expect(sorted(ran())).toEqual(
      sorted([
        ["terminal.park", { terminal: "t1" }],
        ["terminal.park", { terminal: "t3" }],
      ]),
    );
  });

  test(`${path}: a failed park leaves the run's pane in its tab`, async () => {
    world([run("t1"), run("t3"), shell("t2")]);
    const push = log.run.push.bind(log.run);
    log.run.push = (...e: any[]) => {
      if (e[0][0] === "terminal.park" && e[0][1].terminal === "t1") throw new Error("park failed");
      return push(...e);
    };
    await close();
    expect(sorted(ran())).toEqual(
      sorted([
        ["terminal.park", { terminal: "t3" }],
        ["pane.close", { pane: "p-t2" }],
      ]),
    );
  });

  test(`${path}: a tab with only a shell, or an exited run, closes as before`, async () => {
    for (const terms of [[shell("t2")], [run("t1", "exited")]]) {
      log.run.length = 0;
      world(terms);
      await close();
      expect(ran()).toEqual([["tab.close", { id: "tb1" }]]);
    }
  });
}

test("a run parked through the close is not followed: its terminal keeps running", () => {
  seedFeed("mine", {
    at: Date.now(),
    rows: [
      { identifier: "APP-1", uuid: "u-APP-1", title: "T", state: "working", labels: [], run: null },
    ],
    error: null,
  });
  world([run("t1")]);
  fake.shared["bakery.screen"] = "chat";
  const owner: any = {};
  const tick = () => {
    for (const id of ["ticket.focus", "shell.screen"]) get("bakery.task", id).run(null, owner);
  };
  tick();
  tick();
  expect(owner.front).toMatchObject({ address: "t1", identifier: "APP-1" });
  closes.x();
  // Herdr parks t1: its pane and its tab go, it stays live; Herdr shows tb2.
  fake.panes = fake.panes.filter((p: any) => p.terminal !== "t1");
  fake.spaces = [space("sp1", { tabs: [tab("tb2", true)] })];
  const t0 = Date.now();
  try {
    for (const later of [0, 300, 600, 2500, 5000]) {
      setSystemTime(new Date(t0 + later));
      tick();
    }
  } finally {
    setSystemTime();
  }
  expect(fake.shared["bakers.follow"] ?? null).toBe(null);
  expect(fake.shared["bakers.detail"] ?? null).toBe(null);
});
