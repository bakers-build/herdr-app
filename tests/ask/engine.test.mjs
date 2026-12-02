// The Asks engine: which blocked agents become cards, what a card reads from the screen, and when a card goes stale.
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { fake, fakeCx, log, reset, seedFeed, useBakery } from "../fixtures/bakery.ts";

const { Engine } = await import("../../mods/bakers/ask/engine.js");
const { readState } = await import("../../mods/bakers/ask/state.js");

useBakery();
const realNow = Date.now;
let now;
beforeEach(() => {
  reset();
  now = 1_000_000_000_000;
  Date.now = () => now;
});
afterEach(() => {
  Date.now = realNow;
});

const blocked = (o = {}) => ({
  address: "t1",
  state: "live",
  turn: 3,
  labels: { "bakers.ticket": "HERDRAPP-7", "bakers.run": "12" },
  status: { state: "blocked", kind: "permission", msg: "approve Bash: npm test" },
  ...o,
});
const asks = () => readState().asks;
// hc answers: `read` gives the screen of the terminal.
const screens = (text) => {
  fake.exec = (cmd, args) =>
    cmd === "hc" && args[0] === "read"
      ? { code: 0, stdout: JSON.stringify({ text }), stderr: "" }
      : { code: 1, stdout: "", stderr: "unexpected" };
};

test("a blocked bakers run becomes an approval card with its ticket, run and the agent's name", async () => {
  fake.terminals = [blocked()];
  fake.agents = [
    {
      address: "t1",
      pane: "p9",
      tab_name: "Fix readme",
      program: { name: "claude", icon: "c", tint: "#fff" },
    },
  ];
  screens("");
  const cx = fakeCx();
  new Engine().tick(cx);
  await cx.settle();
  assert.equal(asks().length, 1);
  const a = asks()[0];
  assert.equal(a.kind, "APPROVAL");
  assert.equal(a.question, "Allow Bash: npm test");
  assert.equal(a.ticket, "HERDRAPP-7");
  assert.equal(a.run, "12");
  assert.equal(a.agent, "Fix readme");
  assert.equal(a.pane, "p9");
  assert.deepEqual(a.program, { name: "claude", icon: "c", tint: "#fff" });
  assert.equal(a.state, "pending");
});

test("the same dialog on the next tick does not make a second card", async () => {
  fake.terminals = [blocked()];
  screens("");
  const e = new Engine();
  const cx = fakeCx();
  e.tick(cx);
  e.tick(cx);
  await cx.settle();
  assert.equal(asks().length, 1);
});

test("an agent that is not blocked, or whose terminal is not live, gets no card", () => {
  fake.terminals = [blocked({ status: "working" }), blocked({ address: "t2", state: "closed" })];
  new Engine().tick(fakeCx());
  assert.deepEqual(asks(), []);
});

test("a new dialog on the same terminal marks the old pending card Resolved in terminal", async () => {
  fake.terminals = [blocked()];
  screens("");
  const e = new Engine();
  const cx = fakeCx();
  e.tick(cx);
  fake.terminals = [
    blocked({
      turn: 4,
      status: { state: "blocked", kind: "permission", msg: "approve Edit: a.js" },
    }),
  ];
  e.tick(cx);
  await cx.settle();
  const [fresh, old] = asks();
  assert.equal(fresh.state, "pending");
  assert.equal(old.state, "stale");
  assert.equal(old.note, "Resolved in terminal");
});

test("a card without a report reads its numbered options from the screen: yes and no make it an approval", async () => {
  fake.terminals = [blocked({ status: { state: "blocked" } })];
  screens("Run npm test?\n\n❯ 1. Yes\n  2. No\n");
  const cx = fakeCx();
  new Engine().tick(cx);
  assert.equal(asks()[0].kind, "UNCLEAR");
  await cx.settle();
  const a = asks()[0];
  assert.equal(a.kind, "APPROVAL");
  assert.equal(a.source, "screen");
  assert.equal(a.question, "Run npm test?");
  assert.deepEqual(
    a.options.map((o) => [o.n, o.label]),
    [
      [1, "Yes"],
      [2, "No"],
    ],
  );
  assert.equal(a.enriched, true);
  assert.ok(cx.notified > 0);
});

test("options that are not yes and no make a decision card", async () => {
  fake.terminals = [blocked({ status: { state: "blocked" } })];
  screens("Which database?\n❯ 1. Postgres\n  2. SQLite\n");
  const cx = fakeCx();
  new Engine().tick(cx);
  await cx.settle();
  assert.equal(asks()[0].kind, "DECISION");
});

test("a dialog with a tab bar says it holds several questions and offers no options", async () => {
  fake.terminals = [
    blocked({ status: { state: "blocked", kind: "question", msg: "answer: Merge? (Yes · No)" } }),
  ];
  screens("← ☐ Merge  ☐ Rating →\n1. Yes\n2. No");
  const cx = fakeCx();
  new Engine().tick(cx);
  await cx.settle();
  const a = asks()[0];
  assert.equal(a.wizard, true);
  assert.deepEqual(a.options, []);
  assert.equal(a.question, "2 questions in one dialog: Merge · Rating.");
});

test("a report's options take their numbers and details from the screen when they line up", async () => {
  fake.terminals = [
    blocked({
      status: { state: "blocked", kind: "question", msg: "answer: Which DB? (Postgres · SQLite)" },
    }),
  ];
  screens("Which DB?\n❯ 1. Postgres\n      fast and boring\n  2. SQLite\n");
  const cx = fakeCx();
  new Engine().tick(cx);
  await cx.settle();
  const a = asks()[0];
  assert.equal(a.source, "report");
  assert.deepEqual(
    a.options.map((o) => [o.n, o.label, o.detail]),
    [
      [1, "Postgres", "fast and boring"],
      [2, "SQLite", ""],
    ],
  );
});

test("a report with no options takes the screen's options", async () => {
  fake.terminals = [
    blocked({ status: { state: "blocked", kind: "question", msg: "answer: Which DB?" } }),
  ];
  screens("Which DB?\n❯ 1. Postgres\n  2. SQLite\n");
  const cx = fakeCx();
  new Engine().tick(cx);
  await cx.settle();
  assert.deepEqual(
    asks()[0].options.map((o) => o.label),
    ["Postgres", "SQLite"],
  );
});

test("an approval report is led by the screen's question and keeps what the agent wants to do", async () => {
  fake.terminals = [blocked()];
  screens("Do you want to proceed?\n❯ 1. Yes\n  2. No\n");
  const cx = fakeCx();
  new Engine().tick(cx);
  await cx.settle();
  assert.equal(asks()[0].question, "Do you want to proceed? Allow Bash: npm test");
});

test("a card keeps the agent's last sentence from the screen as its context", async () => {
  fake.terminals = [blocked()];
  screens(
    "❯ run the tests\n⏺ I will run the unit tests now.\n\nDo you want to proceed?\n  1. Yes\n  2. No\n",
  );
  const cx = fakeCx();
  new Engine().tick(cx);
  await cx.settle();
  assert.equal(asks()[0].context, "I will run the unit tests now.");
});

test("a screen that cannot be read leaves the card as it was, marked read", async () => {
  fake.terminals = [blocked({ status: { state: "blocked" } })];
  fake.exec = () => {
    throw new Error("hc died");
  };
  const cx = fakeCx();
  new Engine().tick(cx);
  await cx.settle();
  assert.equal(asks()[0].enriched, true);
  assert.equal(asks()[0].kind, "UNCLEAR");
});

test("a stopped agent (logged out) needs no screen read", () => {
  fake.terminals = [blocked({ status: { state: "blocked", kind: "auth", msg: "" } })];
  new Engine().tick(fakeCx());
  assert.equal(asks()[0].kind, "STOPPED");
  assert.equal(asks()[0].enriched, true);
  assert.equal(log.exec.length, 0);
});

test("a card goes stale only after its dialog has been gone for 3 seconds", async () => {
  fake.terminals = [blocked()];
  screens("");
  const e = new Engine();
  const cx = fakeCx();
  e.tick(cx);
  await cx.settle();
  fake.terminals = [blocked({ status: "working" })];
  e.tick(cx);
  assert.equal(asks()[0].state, "pending");
  now += 2000;
  e.tick(cx);
  assert.equal(asks()[0].state, "pending");
  now += 1500;
  e.tick(cx);
  assert.equal(asks()[0].state, "stale");
  assert.equal(asks()[0].note, "Resolved in terminal");
});

test("a card whose terminal closed says Agent closed", async () => {
  fake.terminals = [blocked()];
  screens("");
  const e = new Engine();
  const cx = fakeCx();
  e.tick(cx);
  await cx.settle();
  fake.terminals = [blocked({ address: "t2" })];
  e.tick(cx);
  now += 3500;
  e.tick(cx);
  assert.equal(asks().find((a) => a.address === "t1").note, "Agent closed");
});

test("a dialog that comes back within the grace time keeps its card pending", async () => {
  fake.terminals = [blocked()];
  screens("");
  const e = new Engine();
  const cx = fakeCx();
  e.tick(cx);
  await cx.settle();
  fake.terminals = [blocked({ status: "working" })];
  e.tick(cx);
  fake.terminals = [blocked()];
  now += 2500;
  e.tick(cx);
  now += 2500;
  e.tick(cx);
  assert.equal(asks()[0].state, "pending");
});

test("a stale card comes back to pending when the same dialog shows up again", async () => {
  fake.terminals = [blocked()];
  screens("");
  const e = new Engine();
  const cx = fakeCx();
  e.tick(cx);
  await cx.settle();
  fake.terminals = [blocked({ status: "working" })];
  e.tick(cx);
  now += 3500;
  e.tick(cx);
  assert.equal(asks()[0].state, "stale");
  fake.terminals = [blocked()];
  e.tick(cx);
  assert.equal(asks()[0].state, "pending");
  assert.equal(asks()[0].note, null);
  assert.equal(asks()[0].ended_at, undefined);
});

test("nothing goes stale while no terminal is listed (a reload)", async () => {
  fake.terminals = [blocked()];
  screens("");
  const e = new Engine();
  const cx = fakeCx();
  e.tick(cx);
  await cx.settle();
  fake.terminals = [];
  now += 10000;
  e.tick(cx);
  e.tick(cx);
  assert.equal(asks()[0].state, "pending");
});

test("a failed card whose agent moved on past the sent turn becomes delivered: Picked up late", async () => {
  fake.terminals = [blocked()];
  screens("");
  const e = new Engine();
  const cx = fakeCx();
  e.tick(cx);
  await cx.settle();
  const s = readState();
  Object.assign(s.asks[0], { state: "failed", error: "x", sent_turn: 3 });
  fake.shared["bakers-ask.state"] = s;
  fake.terminals = [blocked({ turn: 5, status: "working" })];
  e.tick(cx);
  const a = asks()[0];
  assert.equal(a.state, "delivered");
  assert.equal(a.note, "Picked up late");
  assert.equal(a.error, null);
});

test("a failed card stays failed while the agent is still at its turn, and goes stale when it closes", async () => {
  fake.terminals = [blocked()];
  screens("");
  const e = new Engine();
  const cx = fakeCx();
  e.tick(cx);
  await cx.settle();
  const s = readState();
  Object.assign(s.asks[0], { state: "failed", sent_turn: 3 });
  fake.shared["bakers-ask.state"] = s;
  fake.terminals = [blocked({ status: "working" })];
  e.tick(cx);
  assert.equal(asks()[0].state, "failed");
  fake.terminals = [blocked({ address: "t9" })];
  e.tick(cx);
  assert.equal(asks().find((a) => a.address === "t1").state, "stale");
  assert.equal(asks().find((a) => a.address === "t1").note, "Agent closed");
});

test("finished cards go after a day, and at most 60 cards are kept", () => {
  const old = {
    id: "o",
    address: "x",
    state: "delivered",
    detected_at: now - 3 * 86400000,
    answered_at: now - 2 * 86400000,
    options: [],
  };
  const recent = {
    id: "r",
    address: "x",
    state: "delivered",
    detected_at: now - 1000,
    answered_at: now - 500,
    options: [],
  };
  const many = Array.from({ length: 70 }, (_, i) => ({
    id: `p${i}`,
    address: `n${i}`,
    state: "pending",
    detected_at: now,
    options: [],
  }));
  fake.shared["bakers-ask.state"] = { schema: 1, asks: [old, recent, ...many], answered: [] };
  fake.terminals = [blocked({ address: "other", status: "working" })];
  new Engine().tick(fakeCx());
  assert.equal(asks().length, 60);
  assert.ok(!asks().some((a) => a.id === "o"));
});

// --- herdr CLI runs ---

const cliRow = { identifier: "HERDRAPP-8", branch: "feat-x", run: { number: 4 } };
const cliWorld = (status = "blocked") => {
  seedFeed("mine", { rows: [cliRow] });
  fake.shared["bakers.cli"] = [{ pane: "w1:p2", status, cwd: "/work/trees/feat-x" }];
};

test("a blocked herdr CLI agent in a bakers worktree becomes a card on its ticket", () => {
  cliWorld();
  new Engine().tick(fakeCx());
  const a = asks()[0];
  assert.equal(a.address, "cli:w1:p2");
  assert.equal(a.ticket, "HERDRAPP-8");
  assert.equal(a.run, 4);
  assert.equal(a.agent, "HERDRAPP-8 (herdr CLI w1:p2)");
  assert.equal(a.kind, "UNCLEAR");
});

test("a herdr CLI agent outside any bakers worktree, or not blocked, gets no card", () => {
  seedFeed("mine", { rows: [cliRow] });
  fake.shared["bakers.cli"] = [
    { pane: "a", status: "blocked", cwd: "/elsewhere" },
    { pane: "b", status: "working", cwd: "/work/trees/feat-x" },
  ];
  new Engine().tick(fakeCx());
  assert.deepEqual(asks(), []);
});

test("a herdr CLI agent that stays blocked keeps one card", () => {
  cliWorld();
  const e = new Engine();
  e.tick(fakeCx());
  now += 5000;
  e.tick(fakeCx());
  assert.equal(asks().length, 1);
  assert.equal(asks()[0].state, "pending");
});

test("a herdr CLI card reads its screen, with the dialog's options", async () => {
  cliWorld();
  fake.exec = (cmd, args) =>
    cmd === "herdr" && args[1] === "read"
      ? { code: 0, stdout: "Proceed?\n❯ 1. Yes\n  2. No\n", stderr: "" }
      : { code: 1, stdout: "", stderr: "" };
  const cx = fakeCx();
  new Engine().tick(cx);
  await cx.settle();
  const a = asks()[0];
  assert.deepEqual(
    a.options.map((o) => o.label),
    ["Yes", "No"],
  );
  assert.match(a.msg, /^-?\d+$/);
});

test("a herdr CLI card goes stale after 3 seconds: Resolved in terminal when the agent runs on, Agent closed when it is gone", () => {
  cliWorld();
  const e = new Engine();
  e.tick(fakeCx());
  fake.shared["bakers.cli"] = [{ pane: "w1:p2", status: "working", cwd: "/work/trees/feat-x" }];
  fake.terminals = [blocked({ address: "t5", status: "working" })];
  e.tick(fakeCx());
  now += 3500;
  e.tick(fakeCx());
  assert.equal(asks()[0].state, "stale");
  assert.equal(asks()[0].note, "Resolved in terminal");

  reset();
  Date.now = () => now;
  cliWorld();
  const e2 = new Engine();
  e2.tick(fakeCx());
  fake.shared["bakers.cli"] = [];
  fake.terminals = [blocked({ address: "t5", status: "working" })];
  e2.tick(fakeCx());
  now += 3500;
  e2.tick(fakeCx());
  assert.equal(asks()[0].note, "Agent closed");
});

test("a herdr CLI card that is blocked again within the grace time stays pending", () => {
  cliWorld();
  const e = new Engine();
  e.tick(fakeCx());
  fake.terminals = [blocked({ address: "t5", status: "working" })];
  fake.shared["bakers.cli"] = [{ pane: "w1:p2", status: "working", cwd: "/work/trees/feat-x" }];
  e.tick(fakeCx());
  cliWorld();
  now += 2000;
  e.tick(fakeCx());
  now += 3000;
  e.tick(fakeCx());
  assert.equal(asks()[0].state, "pending");
});
