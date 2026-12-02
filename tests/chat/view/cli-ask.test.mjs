// The chat's answer card for a run in the herdr CLI: when it shows, what it reads off the pane, and how an answer
// is delivered (the number key, then Enter while the same dialog stays; or typed text), after checking the dialog.
// Copied from tests-bakery/bk-cliask.test.mjs (plan map M5).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  fake,
  log,
  fakeCx,
  byId,
  textOf,
  seedFeed,
  seedChatLog,
  useBakery,
} from "../../fixtures/bakery.ts";

const { theme } = await import("herdr");
const { CliAsk } = await import("../../../mods/bakers/chat/view/cli-ask.js");

useBakery();

const t = theme();
const ok = (stdout = "") => ({ code: 0, stdout, stderr: "" });
const cmds = () => log.exec.map(([c, a]) => [c, ...a].join(" "));
const SCREEN =
  "⏺ I will delete the file.\nDo you want to proceed?\n  1. Yes\n  2. No\n       stop here\n";

// A live herdr CLI run of APP-1 whose pane p1 has the given status; the screen is what the pane reads.
function run({
  status = "blocked",
  screen = SCREEN,
  agent = () => ok(JSON.stringify({ result: { agent: { agent_status: status } } })),
} = {}) {
  seedChatLog({ identifier: "APP-1", live: true });
  seedFeed("mine", {
    at: Date.now(),
    error: null,
    rows: [
      {
        identifier: "APP-1",
        project: { id: "p" },
        branch: "feat/x",
        changed: 1,
      },
    ],
  });
  fake.shared["bakers.cli"] = [{ pane: "p1", status, cwd: "/w/feat/x" }];
  fake.exec = (_cmd, args) => {
    if (args[0] === "agent" && args[1] === "get") return agent();
    if (args[0] === "pane" && args[1] === "read")
      return ok(typeof screen === "function" ? screen() : screen);
    return ok();
  };
}
const ticked = async (ask) => {
  const cx = fakeCx();
  ask.tick(cx);
  await cx.settle();
  return cx;
};

test("no card shows unless the chat shows a live herdr CLI run whose agent is blocked", () => {
  const ask = new CliAsk(null);
  assert.equal(ask.target(), null);
  seedChatLog({ identifier: "APP-1", live: false });
  assert.equal(ask.target(), null);
  run({ status: "working" });
  assert.equal(ask.target(), null);
  seedChatLog({ identifier: "UNKNOWN", live: true });
  assert.equal(ask.target(), null);
  run();
  assert.equal(ask.target(), "cli:p1");
  assert.equal(ask.view(t), null);
});

test("the card reads the pane's dialog every 1.5 seconds and shows the question, options and the agent's context", async () => {
  run();
  const cx0 = fakeCx();
  const ask = new CliAsk(cx0);
  assert.equal(cx0.timers[0].ms, 1500);
  const cx = await ticked(ask);
  assert.equal(cx.notified, 1);
  assert.deepEqual(cmds(), ["herdr pane read p1 --source visible"]);
  assert.deepEqual(
    ask.ask.options.map((o) => o.label),
    ["Yes", "No"],
  );
  const v = ask.view(t);
  assert.equal(textOf(byId(v, "cli-ask")), textOf(v));
  const text = textOf(v);
  // a generic "Do you want to proceed?" leads with what the agent wants to do
  assert.match(text, /The agent asks/);
  assert.match(text, /herdr CLI/);
  assert.match(text, /I will delete the file\./);
  assert.doesNotMatch(text, /Do you want to proceed/);
  assert.equal(textOf(byId(v, "cli-opt-1")), "1 Yes");
  assert.equal(textOf(byId(v, "cli-opt-2")), "2 No stop here");
  assert.equal(byId(v, "cli-opt-1")._a.border_color, "#border");
  assert.equal(textOf(byId(v, "cli-type")), "Other answer");
  assert.equal(textOf(byId(v, "cli-show")), "Show in herdr");
});

test("the option under the terminal's cursor has the accent border", async () => {
  run({ screen: "Pick?\n  1. A\n❯ 2. B\n" });
  const ask = new CliAsk(null);
  await ticked(ask);
  const v = ask.view(t);
  assert.deepEqual(
    [byId(v, "cli-opt-1")._a.border_color, byId(v, "cli-opt-2")._a.border_color],
    ["#border", "#accent"],
  );
});

test("a specific question stays the headline with the agent's context above it; a dialog without options says it waits", async () => {
  run({ screen: "⏺ Context line.\nWhich database?\n1. A\n2. B\n" });
  const ask = new CliAsk(null);
  await ticked(ask);
  const v = ask.view(t);
  assert.match(textOf(v), /Context line\. Which database\?/);
  run({ screen: "nothing numbered here\n" });
  const ask2 = new CliAsk(null);
  await ticked(ask2);
  assert.match(textOf(ask2.view(t)), /It waits in the terminal/);
  run({ screen: "1. only\n" });
  const ask3 = new CliAsk(null);
  await ticked(ask3);
  assert.match(textOf(ask3.view(t)), /Pick an answer/);
});

test("the card goes away when the agent no longer waits, and the same dialog is not read into a new card", async () => {
  run();
  const ask = new CliAsk(null);
  await ticked(ask);
  const first = ask.ask;
  await ticked(ask);
  assert.equal(ask.ask, first);
  fake.shared["bakers.cli"] = [{ pane: "p1", status: "working", cwd: "/w/feat/x" }];
  const cx = fakeCx();
  ask.tick(cx);
  assert.equal(ask.ask, null);
  assert.equal(cx.notified, 1);
  ask.tick(cx);
  assert.equal(cx.notified, 1);
});

test("a failing read keeps the card as it was and tries again on the next tick", async () => {
  run({
    screen: () => {
      throw new Error("gone");
    },
  });
  const ask = new CliAsk(null);
  await ticked(ask);
  assert.equal(ask.ask, null);
  assert.equal(ask.reading, false);
});

test("clicking an option presses its number, waits, and presses Enter while the same dialog is still up", async () => {
  run();
  const ask = new CliAsk(null);
  await ticked(ask);
  log.exec.length = 0;
  const cx = fakeCx();
  byId(ask.view(t), "cli-opt-1")._h.on_click({}, cx);
  assert.equal(ask.state, "sending");
  assert.match(textOf(ask.view(t)), /Sending…/);
  assert.equal(byId(ask.view(t), "cli-opt-1")._h.on_click, undefined);
  assert.equal(byId(ask.view(t), "cli-type"), null);
  await new Promise((r) => setTimeout(r, 0));
  cx.timers.find((x) => x.ms === 1200).f();
  await cx.settle();
  assert.deepEqual(cmds(), [
    "herdr agent get p1",
    "herdr pane read p1 --source visible",
    "herdr pane send-keys p1 1",
    "herdr agent get p1",
    "herdr pane read p1 --source visible",
    "herdr pane send-keys p1 enter",
  ]);
  assert.deepEqual([ask.ask, ask.state, ask.typing], [null, null, false]);
});

test("after the number key no Enter follows when the dialog is gone", async () => {
  let gets = 0;
  run({
    agent: () =>
      ok(
        JSON.stringify({
          result: { agent: { agent_status: gets++ ? "working" : "blocked" } },
        }),
      ),
  });
  const ask = new CliAsk(null);
  await ticked(ask);
  log.exec.length = 0;
  const cx = fakeCx();
  ask.send(cx, ask.ask.options[0]);
  await new Promise((r) => setTimeout(r, 0));
  cx.timers.find((x) => x.ms === 1200).f();
  await cx.settle();
  assert.ok(!cmds().includes("herdr pane send-keys p1 enter"));
  assert.equal(ask.ask, null);
});

test("an answer is not sent when the dialog changed, and the card says to look at the terminal", async () => {
  run();
  const ask = new CliAsk(null);
  await ticked(ask);
  fake.exec = (_c, args) =>
    args[1] === "get"
      ? ok(JSON.stringify({ result: { agent: { agent_status: "blocked" } } }))
      : ok("a different dialog\n1. X\n");
  const cx = fakeCx();
  ask.send(cx, ask.ask.options[0]);
  await cx.settle();
  assert.deepEqual(ask.state, {
    error: "The dialog changed. Look at the terminal.",
  });
  assert.match(textOf(ask.view(t)), /The dialog changed\. Look at the terminal\./);
  assert.equal(byId(ask.view(t), "cli-ask")._a.border_color, "#blocked");
  assert.equal(
    log.exec.some(([, a]) => a[1] === "send-keys"),
    false,
  );
});

test("a refused key shows the pane's message as the error, Enter's refusal too", async () => {
  run();
  const ask = new CliAsk(null);
  await ticked(ask);
  const base = fake.exec;
  fake.exec = (c, a) =>
    a[1] === "send-keys" ? { code: 1, stdout: "", stderr: "  no\n pane  " } : base(c, a);
  const cx = fakeCx();
  ask.send(cx, ask.ask.options[0]);
  await cx.settle();
  assert.deepEqual(ask.state, { error: "no pane" });
  fake.exec = (c, a) => (a[1] === "send-keys" ? { code: 1, stdout: "", stderr: "" } : base(c, a));
  ask.send(cx, ask.ask.options[0]);
  await cx.settle();
  assert.deepEqual(ask.state, { error: "Could not send the answer" });
  let keys = 0;
  fake.exec = (c, a) =>
    a[1] === "send-keys" && keys++ ? { code: 1, stdout: "", stderr: "" } : base(c, a);
  ask.send(cx, ask.ask.options[0]);
  await new Promise((r) => setTimeout(r, 0));
  cx.timers.at(-1).f();
  await cx.settle();
  assert.deepEqual(ask.state, { error: "Could not press Enter" });
});

test("Other answer opens a field; Enter in it sends the text then Enter, an empty field sends nothing", async () => {
  run();
  const ask = new CliAsk(null);
  await ticked(ask);
  const cx = fakeCx();
  byId(ask.view(t), "cli-type")._h.on_click({}, cx);
  assert.equal(ask.typing, true);
  assert.equal(textOf(byId(ask.view(t), "cli-type")), "Cancel");
  assert.equal(cx.notified, 1);
  log.exec.length = 0;
  ask.input._h.submit({}, cx);
  assert.deepEqual(cmds(), []);
  ask.input.set_value("  use sqlite ");
  ask.input._h.submit({}, cx);
  await cx.settle();
  assert.deepEqual(cmds().slice(-2), [
    "herdr pane send-text p1 use sqlite",
    "herdr pane send-keys p1 enter",
  ]);
  assert.equal(ask.input.value(), "");
});

test("Cancel closes the field again, and Show in herdr focuses the agent's pane", async () => {
  run();
  const ask = new CliAsk(null);
  await ticked(ask);
  const cx = fakeCx();
  byId(ask.view(t), "cli-type")._h.on_click({}, cx);
  byId(ask.view(t), "cli-type")._h.on_click({}, cx);
  assert.equal(ask.typing, false);
  log.exec.length = 0;
  byId(ask.view(t), "cli-show")._h.on_click({}, cx);
  assert.deepEqual(cmds(), ["herdr agent focus p1"]);
  fake.exec = () => Promise.reject(new Error("x"));
  await byId(ask.view(t), "cli-show")._h.on_click({}, cx);
});

test("an answer without a card sends nothing", () => {
  const ask = new CliAsk(null);
  ask.send(fakeCx(), null, "x");
  assert.equal(ask.state, null);
});
