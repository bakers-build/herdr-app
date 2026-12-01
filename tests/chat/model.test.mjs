// The reply box's context bar (from the session log and Claude Code's /context): the context cases of
// bk-context-ui-io.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fake, log, useBakery } from "../fixtures/bakery.ts";

// bk/context.js split: its reads went to chat/repository.js, its pure parts to chat/model.js.
const repo = await import("../../mods/bakers/chat/repository.js");
const model = await import("../../mods/bakers/chat/model.js");
const cx = {
  modelName: model.modelName,
  parseContext: model.parseContext,
  contextOf: repo.contextOf,
  sessionOf: repo.sessionOf,
  contextReport: repo.contextReport,
  cwdOf: repo.cwdOf,
};

useBakery();
const ok = (stdout = "") => ({ code: 0, stdout, stderr: "" });
const cmds = () => log.exec.map(([c, a]) => [c, ...a].join(" "));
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
