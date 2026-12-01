// How the Asks screen talks to terminals (Herdr app via hc, herdr CLI via herdr), to the bakers CLI, and keeps its state.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { fake, log, reset } from "herdr";
import * as io from "../mods/bakers-ask/io.js";
import { call, run, BakersError } from "../mods/bakers-ask/cli.js";
import * as st from "../mods/bakers-ask/state.js";

beforeEach(reset);
const ok = (stdout = "") => ({ code: 0, stdout, stderr: "" });
const cmds = () => log.exec.map(([c, a]) => [c, ...a].join(" "));

// --- io ---

test("an address starting with cli: is a herdr CLI run, any other a Herdr app terminal", () => {
  assert.equal(io.isCli("cli:w1:p2"), true);
  assert.equal(io.isCli("t4"), false);
});

test("the herdr CLI agents come from what the Bakery mod published, none when it published nothing", () => {
  assert.deepEqual(io.cliAgents(), []);
  assert.equal(io.cliStatus("cli:p1"), null);
  fake.shared["bakers.cli"] = [{ pane: "p1", status: "blocked", cwd: "/w" }];
  assert.equal(io.cliStatus("cli:p1"), "blocked");
  assert.equal(io.cliStatus("cli:p2"), null);
});

test("read gives the screen text of an app terminal, and nothing when hc fails", async () => {
  fake.exec = () => ok(JSON.stringify({ text: "hello" }));
  assert.equal(await io.read("t1"), "hello");
  assert.deepEqual(cmds(), ["hc read t1 --json"]);
  fake.exec = () => ok(JSON.stringify({}));
  assert.equal(await io.read("t1"), "");
  fake.exec = () => ({ code: 1, stdout: "", stderr: "no" });
  assert.equal(await io.read("t1"), "");
});

test("read gives the visible screen of a herdr CLI pane", async () => {
  fake.exec = () => ok("screen text");
  assert.equal(await io.read("cli:w1:p2"), "screen text");
  assert.deepEqual(cmds(), ["herdr pane read w1:p2 --source visible"]);
  fake.exec = () => ({ code: 2, stdout: "x", stderr: "" });
  assert.equal(await io.read("cli:w1:p2"), "");
});

test("screenMsg is the same for the same last lines and differs when the prompt changes", () => {
  const a = io.screenMsg("old\n\n1. Yes\n2. No\n");
  assert.equal(io.screenMsg("old\n1. Yes\n\n2. No"), a);
  assert.notEqual(io.screenMsg("1. Yes\n2. No\n3. Maybe"), a);
  const many = Array.from({ length: 30 }, (_, i) => `line ${i}`);
  assert.equal(io.screenMsg(["scrolled away", ...many].join("\n")), io.screenMsg(many.join("\n")));
});

test("probe of an app terminal reads its state, message and turn", async () => {
  fake.exec = () =>
    ok(JSON.stringify({ state: "live", status: { state: "blocked", msg: "approve X" }, turn: 4 }));
  assert.deepEqual(await io.probe("t1"), { state: "blocked", msg: "approve X", turn: 4 });
  assert.deepEqual(cmds(), ["hc get t1 --json"]);
  fake.exec = () => ok(JSON.stringify({ state: "live", status: "working" }));
  assert.deepEqual(await io.probe("t1"), { state: "working", msg: "", turn: 0 });
  fake.exec = () => ok(JSON.stringify({ state: "closed", status: "working" }));
  assert.equal((await io.probe("t1")).state, "gone");
  fake.exec = () => ({ code: 1, stdout: "", stderr: "" });
  assert.equal(await io.probe("t1"), null);
});

test("probe of a herdr CLI pane reads the agent status and the screen's message", async () => {
  fake.exec = (_c, args) =>
    args[0] === "agent"
      ? ok(JSON.stringify({ result: { agent: { agent_status: "blocked" } } }))
      : ok("1. Yes\n2. No");
  const p = await io.probe("cli:p1");
  assert.equal(p.state, "blocked");
  assert.equal(p.msg, io.screenMsg("1. Yes\n2. No"));
  assert.equal(p.turn, 0);
  fake.exec = (_c, args) =>
    args[0] === "agent" ? ok(JSON.stringify({ result: { agent_status: "idle" } })) : ok("");
  assert.equal((await io.probe("cli:p1")).state, "idle");
  fake.exec = (_c, args) => (args[0] === "agent" ? ok("") : ok(""));
  assert.equal((await io.probe("cli:p1")).state, "gone");
  fake.exec = () => ({ code: 1, stdout: "", stderr: "" });
  assert.deepEqual(await io.probe("cli:p1"), { state: "gone", msg: "", turn: 0 });
});

test("a key goes to an app terminal through hc and to a herdr CLI pane through send-keys", async () => {
  fake.exec = () => ok();
  await io.keys("t1", "2");
  await io.keys("cli:p1", "enter");
  assert.deepEqual(cmds(), ["hc keys t1 2", "herdr pane send-keys p1 enter"]);
});

test("typed text goes to an app terminal in one hc send, to a herdr CLI pane as text then Enter", async () => {
  fake.exec = () => ok();
  await io.sendText("t1", "hi");
  await io.sendText("cli:p1", "hi");
  assert.deepEqual(cmds(), [
    "hc send --json --force t1 hi",
    "herdr pane send-text p1 hi",
    "herdr pane send-keys p1 enter",
  ]);
});

test("when a herdr CLI pane refuses the text, no Enter follows", async () => {
  fake.exec = () => ({ code: 1, stdout: "", stderr: "nope" });
  const r = await io.sendText("cli:p1", "hi");
  assert.equal(r.stderr, "nope");
  assert.deepEqual(cmds(), ["herdr pane send-text p1 hi"]);
});

// --- cli ---

test("a bakers tool is called with its JSON data and its data comes back parsed", async () => {
  fake.exec = () => ok(JSON.stringify(["Done.", JSON.stringify({ comments: [1] })]));
  assert.deepEqual(await call("tool_api__x", { a: 1 }), { comments: [1] });
  assert.deepEqual(log.exec[0].slice(0, 2), [
    "bakers",
    ["tools", "tool_api__x", "--data", '{"a":1}'],
  ]);
  assert.equal(log.exec[0][2].timeout, 30000);
});

test("bakers output may be a plain object, or an array with its data as a real object", async () => {
  fake.exec = () => ok('{"ok":true}');
  assert.deepEqual(await run(["x"], "x"), { ok: true });
  fake.exec = () => ok(JSON.stringify(["msg", { n: 1 }]));
  assert.deepEqual(await run(["x"], "x"), { n: 1 });
  fake.exec = () => ok(JSON.stringify(["just a message", "not json"]));
  assert.equal(await run(["x"], "x"), null);
});

test("a bakers CLI that cannot be started or is not installed reads as offline", async () => {
  fake.exec = () => {
    throw new Error("spawn failed");
  };
  await assert.rejects(
    run(["x"], "tool"),
    (e) => e instanceof BakersError && e.offline && /spawn failed/.test(e.message),
  );
  fake.exec = () => ({ code: 127, stdout: "", stderr: "" });
  await assert.rejects(
    run(["x"], "tool"),
    (e) => e.offline && e.code === 127 && /not found/.test(e.message),
  );
});

test("a bakers failure carries the CLI's own message, and a tool this CLI lacks is flagged", async () => {
  fake.exec = () => ({
    code: 3,
    stdout: "",
    stderr: JSON.stringify({ error: { message: "No such ticket\nInput schema: {}" } }),
  });
  await assert.rejects(
    run(["x"], "tool"),
    (e) => e.message === "No such ticket" && !e.unknownTool && e.code === 3,
  );
  fake.exec = () => ({
    code: 4,
    stdout: "",
    stderr: JSON.stringify({ error: { message: "unknown tool foo" } }),
  });
  await assert.rejects(run(["x"], "tool"), (e) => e.unknownTool);
  fake.exec = () => ({ code: 1, stdout: "plain failure\n", stderr: "" });
  await assert.rejects(run(["x"], "tool"), (e) => e.message === "plain failure");
  fake.exec = () => ({ code: 1, stdout: "", stderr: "" });
  await assert.rejects(run(["x"], "tool"), (e) => e.message === "bakers failed");
});

test("bakers output that is not JSON is an unreadable-output error naming the tool", async () => {
  fake.exec = () => ok("not json at all");
  await assert.rejects(run(["x"], "tool_a"), /unreadable output for tool_a/);
});

// --- state ---

test("the state is empty until a current record is stored", () => {
  assert.deepEqual(st.readState(), { schema: 1, asks: [], answered: [] });
  fake.shared[st.KEY] = { schema: 9, asks: [] };
  assert.deepEqual(st.readState().asks, []);
  fake.shared[st.KEY] = { schema: 1, asks: [{ id: "a" }], answered: [] };
  assert.equal(st.readState().asks.length, 1);
});

test("update stores a change and writes nothing when nothing changed", () => {
  st.update(() => {});
  assert.equal(log.shared.length, 0);
  const out = st.update((s) => {
    s.asks.push({ id: "a" });
    return "r";
  });
  assert.equal(out, "r");
  assert.equal(log.shared.length, 1);
  assert.equal(st.readState().asks[0].id, "a");
});

test("hash is stable and tells texts apart", () => {
  assert.equal(st.hash("abc"), st.hash("abc"));
  assert.notEqual(st.hash("abc"), st.hash("abd"));
});

test("an agent's status is a word or an object, and its report the report or the status object", () => {
  assert.equal(st.statusOf({ status: "blocked" }), "blocked");
  assert.equal(st.statusOf({ status: { state: "working" } }), "working");
  assert.equal(st.statusOf(null), null);
  assert.deepEqual(st.reportOf({ report: { msg: "r" }, status: { msg: "s" } }), { msg: "r" });
  assert.deepEqual(st.reportOf({ status: { msg: "s" } }), { msg: "s" });
  assert.equal(st.reportOf({ status: "blocked" }), null);
  assert.equal(st.msgOf({ status: { msg: "s" } }), "s");
  assert.equal(st.msgOf({}), "");
});

test("a live terminal is found by address; a closed one is not", () => {
  fake.terminals = [
    { address: "a", state: "live" },
    { address: "b", state: "closed" },
  ];
  assert.equal(st.liveTerminal("a").address, "a");
  assert.equal(st.liveTerminal("b"), null);
});

test("an app ask is still asking while its terminal is blocked on the same message", () => {
  fake.terminals = [{ address: "a", state: "live", status: { state: "blocked", msg: "m" } }];
  assert.equal(st.stillAsking({ address: "a", msg: "m" }), true);
  assert.equal(st.stillAsking({ address: "a", msg: "other" }), false);
  assert.equal(st.stillAsking({ address: "zz", msg: "m" }), false);
});

test("a herdr CLI ask is still asking while its pane is blocked", () => {
  assert.equal(st.stillAsking({ address: "cli:p1" }), false);
  fake.shared["bakers.cli"] = [{ pane: "p1", status: "blocked" }];
  assert.equal(st.stillAsking({ address: "cli:p1" }), true);
  fake.shared["bakers.cli"] = [{ pane: "p1", status: "working" }];
  assert.equal(st.stillAsking({ address: "cli:p1" }), false);
});

test("agentFor finds the agent of a terminal", () => {
  fake.agents = [{ address: "a", pane: "p" }];
  assert.equal(st.agentFor("a").pane, "p");
  assert.equal(st.agentFor("b"), null);
});

test("an agent is named by its tab, else its terminal title, else its program", () => {
  assert.equal(st.agentName(null, { name: "T", address: "a" }), "T");
  assert.equal(st.agentName(null, { address: "a" }), "a");
  assert.equal(st.agentName(null, null), "agent");
  assert.equal(st.agentName({ tab_name: "Readme" }, null), "Readme");
  assert.equal(
    st.agentName({ tab_name: "3", title: "* Fix login", program: { name: "claude" } }, null),
    "Fix login",
  );
  assert.equal(
    st.agentName({ tab_name: "3", title: "claude", program: { name: "claude" } }, null),
    "claude",
  );
  assert.equal(st.agentName({ tab_name: "3", address: "a" }, null), "3");
  assert.equal(st.agentName({ tab_name: "", address: "a" }, null), "a");
});

test("age says now, minutes, hours and days", () => {
  assert.equal(st.age(30_000), "now");
  assert.equal(st.age(5 * 60000), "5m");
  assert.equal(st.age(3 * 3600000), "3h");
  assert.equal(st.age(50 * 3600000), "2d");
});
