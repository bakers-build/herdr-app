// How the agents' terminals are read and answered (Herdr app via hc, herdr CLI via herdr): the io cases of the
// Asks screen and of the chat's copy.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fake, log, useBakery } from "../fixtures/bakery.ts";

const io = await import("../../mods/bakers/core/terminal.js");

useBakery();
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

// --- prompt-io (the same io as the Asks screen's, copied for the chat) ---

test("an app terminal is read, probed, keyed and typed to through hc", async () => {
  fake.exec = (_c, a) =>
    a[0] === "read"
      ? ok(JSON.stringify({ text: "hi" }))
      : a[0] === "get"
        ? ok(
            JSON.stringify({
              state: "live",
              status: { state: "blocked", msg: "m" },
              turn: 2,
            }),
          )
        : ok();
  assert.equal(await io.read("t1"), "hi");
  assert.deepEqual(await io.probe("t1"), {
    state: "blocked",
    msg: "m",
    turn: 2,
  });
  await io.keys("t1", "2");
  await io.sendText("t1", "go");
  assert.deepEqual(cmds().slice(2), ["hc keys t1 2", "hc send --json --force t1 go"]);
  fake.exec = () => ({ code: 1, stdout: "", stderr: "" });
  assert.equal(await io.read("t1"), "");
  assert.equal(await io.probe("t1"), null);
});

test("a herdr CLI pane is read, probed, keyed and typed to through the herdr command", async () => {
  fake.shared["bakers.cli"] = [{ pane: "p1", status: "blocked" }];
  assert.equal(io.isCli("cli:p1"), true);
  assert.equal(io.cliStatus("cli:p1"), "blocked");
  assert.equal(io.cliStatus("cli:p9"), null);
  fake.exec = (_c, a) =>
    a[0] === "agent"
      ? ok(JSON.stringify({ result: { agent: { agent_status: "idle" } } }))
      : ok("screen");
  const p = await io.probe("cli:p1");
  assert.deepEqual([p.state, p.msg === io.screenMsg("screen")], ["idle", true]);
  await io.keys("cli:p1", "enter");
  await io.sendText("cli:p1", "hi");
  assert.deepEqual(cmds().slice(-3), [
    "herdr pane send-keys p1 enter",
    "herdr pane send-text p1 hi",
    "herdr pane send-keys p1 enter",
  ]);
  fake.exec = () => ({ code: 1, stdout: "", stderr: "" });
  assert.equal(await io.read("cli:p1"), "");
  assert.deepEqual(await io.probe("cli:p1"), {
    state: "gone",
    msg: "",
    turn: 0,
  });
  assert.equal((await io.sendText("cli:p1", "x")).code, 1);
});
