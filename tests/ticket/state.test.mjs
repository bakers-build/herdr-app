// The Bakery's ticket navigation: what opening a ticket, its Run or Ask tab, a run terminal or another mod's request
// does. The runopen cases and the navigation cases of bk-data; bk-data's startData case as the two bakery.task entries
// of the ticket module; the Run tab without a terminal compared with bk/data.js.
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { expect, setSystemTime } from "bun:test";
import {
  fake,
  log,
  fakeCx,
  agent,
  space,
  seedFeed,
  seedChatLog,
  feedOf,
  chatLogOf,
  world,
  unworld,
  useBakery,
} from "../fixtures/bakery.ts";

const st = await import("../../mods/bakers/ticket/state.js");
const { startBakery } = await import("../../mods/bakers/shell/state.js");
const { bakery } = await import("../../mods/bakers/ticket/store.js");
const { get } = await import("../../mods/bakers/core/registry.js");
// bk/data.js's navigation, from where it lives now; startData is the ticket module's bakery.task entries, which
// the Bakery's runtime owner starts (shell/state.js startBakery).
const d = { ...st, startData: (cx) => startBakery(cx, {}, false) };
const focusRun = st.focusRun;

useBakery();
afterEach(unworld);
// Every case runs at T0 (the Run tab parity cases need a fixed clock).
const T0 = Date.UTC(2026, 11, 1, 10);
beforeEach(() => setSystemTime(new Date(T0)));
afterEach(() => setSystemTime());

const ok = (stdout = "") => ({ code: 0, stdout, stderr: "" });
const row = (id, extra = {}) => ({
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
  ...extra,
});
const setRows = (rs, which = "mine") => seedFeed(which, { at: Date.now(), rows: rs, error: null });

// --- runopen ---

const tab = (id) => ({
  id,
  index: 1,
  name: "run",
  named: true,
  active: false,
  status: null,
  panes: 1,
  settled: false,
});

// VOLKSTHEAT-1 (2026-12-01): the run waited at Claude Code's import dialog inside bakers' launch wrapper, so Herdr
// saw no agent in it; opening the run kept waiting for one and never showed anything.
test("a run terminal with a tab but no agent Herdr knows opens its tab, not a new one", () => {
  fake.agents = [];
  fake.spaces = [space("sp1", { tabs: [tab("tb1"), tab("tb2")] })];
  fake.panes = [{ terminal: "t2r", tab: "tb2" }];
  focusRun("t2r");
  assert.deepEqual(
    log.run.filter(([n]) => n !== "layout.select").map(([n, a]) => [n, a.id ?? a.terminal]),
    [
      ["space.select", "sp1"],
      ["tab.select", "tb2"],
    ],
  );
  assert.equal(fake.shared["bakery.screen"], "tab");
});

test("a run terminal without a tab gets one (terminal.keep)", () => {
  fake.agents = [];
  focusRun("t9");
  assert.deepEqual(
    log.run.map(([n, a]) => [n, a.terminal]),
    [["terminal.keep", "t9"]],
  );
});

// --- opening ---

const live = {
  state: "live",
  address: "t1",
  status: "working",
  labels: { "bakers.ticket": "APP-1" },
};
const runs = () =>
  log.run
    .filter(([n]) => n !== "layout.select" && n !== "layout.show")
    .map(([n, a]) => [n, a.id ?? a.terminal]);
const screens = () => log.run.filter(([n]) => n === "layout.select").map(([, a]) => a.child);

test("opening a ticket shows its page on the Ticket tab and its identifier as the open ticket", () => {
  d.openTicket(row("APP-1"));
  assert.equal(fake.shared["bakers.ticket.open"], "APP-1");
  assert.equal(fake.shared["bakers.detail"].tab, "ticket");
  assert.equal(fake.shared["bakers.detail"].project, "pr1");
  assert.deepEqual(screens(), ["ticket"]);
  assert.ok(log.run.some(([n, a]) => n === "layout.show" && a.id === "ticket-head"));
});

test("the Ask tab shows the Asks screen", () => {
  d.openDetail(row("APP-1"), "ask");
  assert.deepEqual(screens(), ["asks"]);
});

test("the Run tab of a ticket with a live terminal opens that run's chat in its tab", () => {
  fake.terminals = [live];
  fake.agents = [agent("t1", "working")];
  d.openDetail(row("APP-1"), "run");
  assert.deepEqual(runs(), [
    ["space.select", "sp1"],
    ["tab.select", "tb-t1"],
    ["agent.focus", "t1"],
  ]);
  assert.equal(fake.shared["bakery.agent"], "t1");
  assert.equal(d.openRun(row("NONE")), false);
  assert.equal(d.openRun(row("APP-1")), true);
});

test("the Run tab of an ended run shows the run's log in the chat, with a note that the agent cannot reply", async () => {
  fake.exec = () => ok("/h/s.jsonl\n");
  d.openDetail(
    row("APP-1", {
      title: "Fix it",
      run: { number: 4 },
      attention: "review",
      branch: "feat/x",
    }),
    "run",
  );
  await new Promise((r) => setTimeout(r, 10));
  const l = chatLogOf();
  assert.deepEqual([l.identifier, l.path, l.waits, l.live], ["APP-1", "/h/s.jsonl", true, false]);
  assert.equal(l.title, "APP-1 · Fix it · run #4 · ended, its log");
  assert.equal(
    l.note,
    "APP-1: Ready for review. The run has ended; its agent cannot take a reply.",
  );
  assert.deepEqual(screens(), ["chat"]);
  d.openDetail(row("APP-2", { branch: "feat/y" }), "run");
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(chatLogOf().note, "This run has ended. Its agent cannot take a reply.");
});

test("the Run tab of a run in the herdr CLI shows its log as live and says to answer under Ask", async () => {
  fake.exec = () => ok("/h/s.jsonl\n");
  const r = row("APP-1", {
    branch: "feat/x",
    cli: { pane: "p1", status: "blocked", cwd: "/w/feat/x" },
  });
  d.openDetail(r, "run");
  await new Promise((res) => setTimeout(res, 10));
  const l = chatLogOf();
  assert.equal(l.live, true);
  assert.equal(l.title, "APP-1 · T APP-1 · herdr CLI p1, read from its log");
  assert.equal(
    l.note,
    "APP-1 runs in the herdr CLI (p1): Agent waits for you (herdr CLI). Answer it under Ask.",
  );
});

test("the Run tab of a ticket with no log falls back to the Ticket tab with a note", async () => {
  fake.exec = () => ok("");
  d.openDetail(row("APP-1", { branch: "feat/x" }), "run");
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(fake.shared["bakers.detail"].tab, "ticket");
  assert.equal(
    fake.shared["bakers.detail"].note,
    "No run of this ticket left a log on this computer.",
  );
  assert.deepEqual(screens(), ["ticket"]);
  fake.exec = () => {
    throw new Error("boom");
  };
  log.run.length = 0; // only the failing lookup's own layout calls count below
  d.openDetail(row("APP-1", { branch: "feat/x" }), "run");
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(screens().at(-1), "ticket");
});

// --- focus, requests ---

test("a run terminal with an agent and a tab opens that tab and its chat", () => {
  fake.agents = [agent("t1", "working")];
  d.focusRun("t1");
  assert.deepEqual(runs(), [
    ["space.select", "sp1"],
    ["tab.select", "tb-t1"],
    ["agent.focus", "t1"],
  ]);
});

test("a run terminal without a tab is kept, then its tab shows once Herdr has it; a stale wait is dropped", () => {
  const cx = fakeCx();
  d.startData(cx);
  const focus = () => get("bakery.task", "ticket.focus").run(cx, {});
  d.focusRun("t9");
  assert.deepEqual(runs(), [["terminal.keep", "t9"]]);
  assert.equal(fake.shared["bakers.pendingFocus"].address, "t9");
  focus();
  assert.ok(fake.shared["bakers.pendingFocus"]);
  fake.panes = [{ terminal: "t9", tab: "tb9" }];
  fake.spaces = [space("sp1", { tabs: [{ id: "tb9", panes: 1 }] })];
  focus();
  assert.equal(fake.shared["bakers.pendingFocus"], null);
  assert.ok(log.run.some(([n, a]) => n === "tab.select" && a.id === "tb9"));
  fake.shared["bakers.pendingFocus"] = {
    address: "t8",
    at: Date.now() - 20000,
  };
  focus();
  assert.equal(fake.shared["bakers.pendingFocus"], null);
});

test("another mod's request to open a ticket, with or without a tab, opens it once", () => {
  const cx = fakeCx();
  d.startData(cx);
  const focus = () => get("bakery.task", "ticket.focus").run(cx, {});
  setRows([row("APP-1")]);
  fake.shared["bakers.open.request"] = "APP-1#ask";
  focus();
  assert.equal(fake.shared["bakers.open.request"], null);
  assert.equal(fake.shared["bakers.detail"].tab, "ask");
  fake.shared["bakers.open.request"] = "APP-1";
  focus();
  assert.equal(fake.shared["bakers.detail"].tab, "ticket");
  fake.shared["bakers.open.request"] = "UNKNOWN-1";
  focus();
  assert.equal(fake.shared["bakers.open.request"], null);
});

// --- the ticket module's bakery.task entries (bk-data's startData case) ---

const included = [{ id: "pr1", type: "bb_project--bb_project", attributes: { name: "App" } }];
const ticketDoc = {
  data: [
    {
      id: "u1",
      type: "bb_ticket--bb_ticket",
      attributes: { identifier: "APP-1", title: "Ticket 1", state: "working", changed: 1000 },
      relationships: { project_id: { data: { id: "pr1", type: "bb_project--bb_project" } } },
    },
  ],
  included,
};

test("starting the data loads at once and again every five seconds", async () => {
  bakery._resetMeForTests();
  const seen = world((u) =>
    /\/jsonapi$/.test(u)
      ? { meta: { links: { me: { meta: { id: "me1" } } } } }
      : u.includes("/bb_run/")
        ? { data: [] }
        : ticketDoc,
  );
  const t = get("bakery.task", "ticket.refresh");
  assert.deepEqual([t.every, t.now], [5000, true]);
  const cx = fakeCx();
  t.run(cx, {});
  await cx.settle();
  assert.ok(bakery.data());
  const n = seen.length,
    notified = cx.notified;
  feedOf("mine").at = 0;
  t.run(cx, {});
  await cx.settle();
  assert.ok(seen.length > n);
  assert.ok(cx.notified > notified, "the repeat run notifies");
});

test("the open requests and run waits are looked at every 300 ms, not at the start", () => {
  const t = get("bakery.task", "ticket.focus");
  assert.deepEqual([t.every, t.now], [300, false]);
  setRows([row("APP-1")]);
  fake.shared["bakers.open.request"] = "APP-1";
  t.run(fakeCx(), {});
  assert.equal(fake.shared["bakers.open.request"], null);
  assert.equal(fake.shared["bakers.detail"].tab, "ticket");
});

test("the open command asks to open a ticket as another mod would", async () => {
  const { dispatch } = await import("../../mods/bakers/shell/state.js");
  await dispatch("open:HERDRAPP-41#run");
  assert.equal(fake.shared["bakers.open.request"], "HERDRAPP-41#run");
});

// --- the Run tab without a terminal, as bk/data.js opened it (recorded while it existed) ---

const ended = row("APP-1", {
  title: "Fix it",
  run: { number: 4 },
  attention: "review",
  branch: "feat/x",
});
const cliRun = row("APP-1", {
  branch: "feat/x",
  cli: { pane: "p1", status: "blocked", cwd: "/w/feat/x" },
});

/** openDetail(r, "run") of one side, from an empty shared state: its shared writes and screens in order. */
async function runTab(openDetail, r) {
  fake.shared = {};
  log.shared.length = 0;
  log.run.length = 0;
  openDetail(r, "run");
  await new Promise((res) => setTimeout(res, 10));
  // No log is undefined, as the shared key that held it read before Task 22 (the snapshot's words).
  return {
    shared: log.shared.map(([k, v]) => [k, v]),
    screens: screens(),
    log: chatLogOf() ?? undefined,
  };
}
/** The Run tab click on ticket/state.js. */
async function both(r) {
  const now = await runTab(st.openDetail, r);
  expect(now).toMatchSnapshot();
  return now;
}

test("a found log opens the chat with that log", async () => {
  fake.exec = (cmd, args) =>
    cmd === "sh" && args[1].startsWith("ls -t") ? ok("/h/s.jsonl\n") : ok("");
  for (const r of [ended, cliRun]) {
    const now = await both(r);
    // The log stays in memory; shared holds its revision, the time it was set.
    assert.deepEqual(now.shared.find(([k]) => k === "bakery.chat.log.rev")[1], T0);
    assert.equal(now.log.path, "/h/s.jsonl");
    assert.equal(fake.shared["bakery.screen"], "chat");
    assert.deepEqual(now.screens, ["chat"]);
  }
});

test('no log falls back to the ticket tab with the note "No run of this ticket left a log on this computer."', async () => {
  fake.exec = () => ok("");
  const now = await both(ended);
  assert.equal(fake.shared["bakers.detail"].tab, "ticket");
  assert.equal(
    fake.shared["bakers.detail"].note,
    "No run of this ticket left a log on this computer.",
  );
  assert.equal(fake.shared["bakery.screen"], "ticket");
  assert.equal(chatLogOf(), null);
  assert.deepEqual(now.screens, ["ticket"]);
});

test("a failed lookup shows the ticket tab without a note", async () => {
  fake.exec = () => {
    throw new Error("boom");
  };
  const now = await both(ended);
  assert.equal(fake.shared["bakers.detail"].tab, "run");
  assert.equal(fake.shared["bakers.detail"].note, undefined);
  assert.equal(fake.shared["bakery.screen"], "ticket");
  assert.equal(chatLogOf(), null);
  assert.deepEqual(now.screens, ["ticket"]);
});

test("frontTicket: the open ticket, else the run log's, else the shown terminal's", () => {
  fake.shared["bakers.detail"] = { identifier: "APP-1", tab: "ticket" };
  assert.equal(st.frontTicket(), "APP-1");
  fake.shared["bakers.detail"] = null;
  fake.shared["bakery.screen"] = "ticket";
  assert.equal(st.frontTicket(), null);
  fake.shared["bakery.screen"] = "chat";
  seedChatLog({ identifier: "APP-2" });
  assert.equal(st.frontTicket(), "APP-2");
  seedChatLog(null);
  fake.agents = [agent("t1", "working")];
  fake.terminals = [live];
  assert.equal(st.frontTicket(), "APP-1");
  st.leaveDetail();
  fake.shared["bakers.detail"] = { identifier: "APP-1" };
  st.leaveDetail();
  assert.equal(fake.shared["bakers.detail"], null);
  assert.deepEqual(log.run.at(-1), ["layout.hide", { id: "ticket-head" }]);
});
