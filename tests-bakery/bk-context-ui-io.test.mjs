// The reply box's context bar (from the session log and Claude Code's /context), the shared view pieces
// (light, segmented control, outline button, chips) and the terminal io the answer cards use.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { fake, log, reset, theme } from "./stub/herdr.mjs";
import { byId, textOf } from "./stub/ui.mjs";
import * as cx from "../mods/bakery/bk/context.js";
import * as ui from "../mods/bakery/bk/ui.js";
import * as io from "../mods/bakery/bk/prompt-io.js";

beforeEach(reset);
const ok = (stdout = "") => ({ code: 0, stdout, stderr: "" });
const cmds = () => log.exec.map(([c, a]) => [c, ...a].join(" "));
const t = theme();
const usage = (u, model = "claude-opus-5-5") => JSON.stringify({ message: { model, usage: u } });

// --- context ---

test("the model's name shows as the picker spells it, a plain id without claude-, Model for none", () => {
  assert.equal(cx.modelName("claude-opus-5-5-20260101"), "Opus 5.5");
  assert.equal(cx.modelName("claude-weird-9"), "weird-9");
  assert.equal(cx.modelName(null), "Model");
});

test("the context use is read from the last answer in the log tail, cache tokens included", async () => {
  fake.exec = () =>
    ok(
      [
        usage({ input_tokens: 10 }),
        'not json but has "usage"',
        '{"no":"usage","usage":1}',
        usage({
          input_tokens: 1000,
          cache_read_input_tokens: 90000,
          cache_creation_input_tokens: 9000,
        }),
        "",
      ].join("\n"),
    );
  assert.deepEqual(await cx.contextOf("/s/log.jsonl"), {
    used: 100000,
    window: 200000,
    pct: 50,
    model: "claude-opus-5-5",
    usedText: "100K",
    windowText: "200K",
  });
  assert.deepEqual(cmds(), ["tail -c 400000 /s/log.jsonl"]);
});

test("a [1m] model or a use above 200K has the 1M window; no log or no use gives null", async () => {
  fake.exec = () => ok(usage({ input_tokens: 500000 }));
  const big = await cx.contextOf("/s/log.jsonl");
  assert.equal(big.windowText, "1M");
  assert.equal(big.pct, 50);
  fake.exec = () => ok(usage({ input_tokens: 10 }, "claude-opus-5-5[1m]"));
  assert.equal((await cx.contextOf("/s/log.jsonl")).window, 1000000);
  fake.exec = () => ok("");
  assert.equal(await cx.contextOf("/s/log.jsonl"), null);
  assert.equal(await cx.contextOf(null), null);
});

const REPORT = `**Model:** claude-opus-5-5
**Tokens:** 56.2k / 200k (28%)

### Estimated usage by category

| Category | Tokens | Percentage |
|---|---|---|
| System prompt | 4.1k | 2.0% |
| Messages | 1.2m | 60% |
| Free space | 800 | 0.4% |

### Other
`;

test("Claude Code's /context text gives the model, the use and each category's share", () => {
  const r = cx.parseContext(REPORT);
  assert.equal(r.model, "claude-opus-5-5");
  assert.deepEqual(
    [r.used, r.window, r.pct, r.usedText, r.windowText],
    [56200, 200000, 28, "56.2k", "200k"],
  );
  assert.deepEqual(
    r.categories.map((c) => [c.name, c.tokens, c.pct]),
    [
      ["System prompt", 4100, 2],
      ["Messages", 1200000, 60],
      ["Free space", 800, 0.4],
    ],
  );
  assert.equal(cx.parseContext("nothing useful"), null);
  assert.equal(cx.parseContext(undefined), null);
});

test("a session log path gives its config home and session id, anything else none", () => {
  assert.deepEqual(cx.sessionOf("/h/.claude/projects/-p/ab12-cd.jsonl"), {
    home: "/h/.claude",
    sid: "ab12-cd",
  });
  assert.equal(cx.sessionOf("/h/log.txt"), null);
  assert.equal(cx.sessionOf(undefined), null);
});

test("the context report forks the session in its worktree with /context and parses the answer", async () => {
  fake.exec = () => ok(JSON.stringify({ result: REPORT }));
  const r = await cx.contextReport("/h/.claude/projects/-p/ab12.jsonl", "/w/tree");
  assert.equal(r.pct, 28);
  const [cmd, args, opts] = log.exec[0];
  assert.equal(cmd, "sh");
  assert.deepEqual(args.slice(2), ["sh", "/w/tree", "/h/.claude", "ab12"]);
  assert.match(args[1], /--fork-session --no-session-persistence "\/context"/);
  assert.equal(opts.timeout, 90000);
});

test("the context report says why it has no numbers, and none without a session or folder", async () => {
  fake.exec = () => ({
    code: 1,
    stdout: "",
    stderr: "  claude: not logged in\n",
  });
  assert.deepEqual(await cx.contextReport("/h/.claude/projects/-p/ab12.jsonl", "/w"), {
    error: "claude: not logged in",
  });
  fake.exec = () => ok(JSON.stringify({ result: "hello" }));
  assert.deepEqual(await cx.contextReport("/h/.claude/projects/-p/ab12.jsonl", "/w"), {
    error: "Claude Code's /context gave no numbers.",
  });
  assert.equal(await cx.contextReport("/h/x.txt", "/w"), null);
  assert.equal(await cx.contextReport("/h/.claude/projects/-p/ab12.jsonl", null), null);
});

test("the session's working folder is the first cwd in its log, null when there is none", async () => {
  fake.exec = () => ok('"cwd":"/w/tree"\n');
  assert.equal(await cx.cwdOf("/s/log.jsonl"), "/w/tree");
  assert.equal(log.exec[0][1].at(-1), "/s/log.jsonl");
  fake.exec = () => ok("");
  assert.equal(await cx.cwdOf("/s/log.jsonl"), null);
});

// --- ui ---

test("the light of a ticket is a spinner when working and a coloured dot or a ring otherwise", () => {
  assert.equal(ui.lightMark("working", t).tag, "svg");
  assert.equal(ui.lightMark("blocked", t)._a.bg, "#blocked");
  assert.equal(ui.lightMark("waiting", t)._a.bg, ui.YELLOW);
  assert.equal(ui.lightMark("running", t)._a.bg, "#done");
  assert.equal(ui.lightMark("idle", t)._a.border_color, "#dim");
});

test("a kind chip names the dialog (QUESTION, PLAN, REVIEW, APPROVAL, REPLY), an unknown kind in capitals", () => {
  const label = (k) => textOf(ui.kindChip(k, t));
  assert.deepEqual(["question", "plan_ready", "review", "blocked", "turn", "odd"].map(label), [
    "QUESTION",
    "PLAN",
    "REVIEW",
    "APPROVAL",
    "REPLY",
    "ODD",
  ]);
  const real = { blocked: "#ff9f0a", muted: "#888888" }; // a real theme has no key named like a colour
  assert.equal(ui.kindChip("question", real)._a.bg, "#ff9f0a");
  assert.equal(ui.kindChip("plan_ready", real)._a.bg, ui.YELLOW);
  assert.equal(ui.kindChip("review", real)._a.bg, "#888888");
});

test("a label chip, mono text and a row show their text", () => {
  assert.equal(textOf(ui.labelChip("bug", t)), "bug");
  assert.equal(textOf(ui.mono("abc", t)), "abc");
  assert.equal(textOf(ui.row("a", "b")), "a b");
});

test("a segmented control picks the clicked option, not the current or a disabled one, and shows a badge count", () => {
  const picked = [];
  const c = {
    notified: 0,
    notify() {
      this.notified++;
    },
  };
  const seg = ui.segmented(
    t,
    "a",
    [
      ["a", "Ticket"],
      ["b", "Run", false, 3],
      ["c", "Ask", true],
    ],
    (k) => picked.push(k),
    "s",
    { b: "the run" },
  );
  byId(seg, "s-b")._h.on_click({}, c);
  assert.deepEqual(picked, ["b"]);
  assert.equal(c.notified, 1);
  assert.equal(byId(seg, "s-a")._h.on_click, undefined);
  assert.equal(byId(seg, "s-c")._h.on_click, undefined);
  assert.equal(byId(seg, "s-b")._a.tooltip, "the run");
  assert.equal(textOf(byId(seg, "s-b")), "Run 3");
  assert.equal(textOf(byId(seg, "s-a")), "Ticket");
});

test("an outline button runs its action on click without letting the click through, none when off", () => {
  let n = 0;
  const stops = [];
  const c = { stop_propagation: () => stops.push(1) };
  const b = ui.outline("o", "Run", t, () => n++);
  b._h.on_mouse_down({}, c);
  b._h.on_click({}, c);
  assert.equal(n, 1);
  assert.equal(stops.length, 2);
  const off = ui.outline("o2", "Run", t, () => n++, { off: true });
  assert.equal(off._h.on_click, undefined);
  assert.equal(ui.outline("o3", "Run", t, () => {}, { on: true })._a.border_color, "#accent");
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
