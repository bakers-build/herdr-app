// A finished run's session log as the chat shows it: which newest log is found for a branch, which turns count
// as the developer's, how tool calls fold into chips, and what a call that never got an answer says.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fake, log, useBakery } from "../fixtures/bakery.ts";

// bk/transcript.js split: its reads went to chat/repository.js, its pure parts to chat/model.js.
const repo = await import("../../mods/bakers/chat/repository.js");
const model = await import("../../mods/bakers/chat/model.js");
const tr = {
  findLog: repo.findLog,
  readLog: repo.readLog,
  readChatRows: repo.readChatRows,
  parseLog: model.parseLog,
  toolsLine: model.toolsLine,
  chatRows: model.chatRows,
};

useBakery();
const L = (...es) => es.map((e) => JSON.stringify(e)).join("\n");
const user = (content, extra = {}) => ({
  type: "user",
  message: { content },
  ...extra,
});
const asst = (...content) => ({ type: "assistant", message: { content } });
const use = (id, name, input) => ({ type: "tool_use", id, name, input });
const result = (id, content, is_error) => ({
  type: "user",
  message: {
    content: [{ type: "tool_result", tool_use_id: id, content, is_error }],
  },
});

test("the newest session log of a branch is looked up by its folder slug, none without a branch or a log", async () => {
  fake.exec = () => ({
    code: 0,
    stdout: "/h/.cache/bakers/agent-homes/a/b/projects/x-feat-t-1/s.jsonl\n",
    stderr: "",
  });
  assert.equal(
    await tr.findLog("feat/t.1"),
    "/h/.cache/bakers/agent-homes/a/b/projects/x-feat-t-1/s.jsonl",
  );
  assert.deepEqual(log.exec[0][1].slice(2), ["sh", fake.home, "feat-t-1"]);
  fake.exec = () => ({ code: 0, stdout: "\n", stderr: "" });
  assert.equal(await tr.findLog("feat/x"), null);
  assert.equal(await tr.findLog(null), null);
});

test("the log reads as prompt, agent and user rows; skill text, commands and tool results are not the developer's", () => {
  const rows = tr.parseLog(
    `${L(
      { type: "summary" },
      user("  the ticket  "),
      asst({ type: "text", text: " On it " }),
      user("Base directory for this skill: /x"),
      user("<command-name>x</command-name>"),
      user([{ type: "text", text: "meta" }], { isMeta: true }),
      user([{ type: "tool_result", content: "r" }]),
      user([{ type: "text", text: "go on" }]),
      user(""),
    )}\ncut line {`,
  );
  assert.deepEqual(rows, [
    { k: "prompt", text: "the ticket" },
    { k: "agent", text: "On it" },
    { k: "user", text: "go on" },
  ]);
});

test("tool calls in a row fold into one tools row with a count per tool, shown as a line", () => {
  const rows = tr.parseLog(
    L(
      user("p"),
      asst(use("1", "Bash", {}), use("2", "Bash", {}), use("3", "mcp__paper__get_jsx", {})),
      asst({ type: "text", text: "done" }),
    ),
  );
  assert.deepEqual(rows[1], {
    k: "tools",
    tools: { Bash: 2, mcp__paper__get_jsx: 1 },
  });
  assert.equal(tr.toolsLine(rows[1].tools), "Bash ×2 · get_jsx");
  assert.equal(rows.length, 3);
});

test("readLog reads the file and parses it", async () => {
  fake.readText = () => L(user("p"));
  assert.deepEqual(await tr.readLog("/s.jsonl"), [{ k: "prompt", text: "p" }]);
});

test("chat rows carry user and assistant text with their time, a first user turn included", () => {
  const rows = tr.chatRows(
    L(
      { ...user("hello"), timestamp: "2026-12-01T10:00:00Z" },
      {
        ...asst({ type: "text", text: "hi" }),
        timestamp: "2026-12-01T10:00:05Z",
      },
      user("<local-command-stdout>x</local-command-stdout>"),
    ),
  );
  assert.deepEqual(rows, [
    {
      type: "row",
      id: "log-0",
      k: "user",
      text: "hello",
      ts: Date.parse("2026-12-01T10:00:00Z"),
    },
    {
      type: "row",
      id: "log-1",
      k: "assistant",
      text: "hi",
      ts: Date.parse("2026-12-01T10:00:05Z"),
    },
  ]);
});

test("tool calls make one tools row with a chip per tool: verb, symbol, summary and output from the result", () => {
  const rows = tr.chatRows(
    L(
      user("p"),
      asst(
        use("a", "Bash", { command: "ls\nmore" }),
        use("b", "Bash", { command: "pwd" }),
        use("c", "Read", { file_path: "/f" }),
        use("d", "Grep", { pattern: "x" }),
        use("e", "mcp__paper__get_jsx", { query: "q" }),
      ),
      result("a", "file1", false),
      result("b", [{ text: "line" }, { text: "two" }], true),
      result("c", "x".repeat(2000)),
    ),
  );
  assert.equal(rows.length, 2);
  const chips = rows[1].chips;
  assert.deepEqual(
    chips.map((c) => [c.symbol, c.text]),
    [
      ["terminal", "Ran 2 commands"],
      ["doc.text", "Read a file"],
      ["magnifyingglass", "Used Grep"],
      ["wrench", "Used get_jsx"],
    ],
  );
  const bash = chips[0].calls;
  assert.deepEqual(
    [bash[0].summary, bash[0].output, bash[0].done, bash[0].error],
    ["ls", "file1", true, false],
  );
  assert.deepEqual([bash[1].output, bash[1].error], ["line\ntwo", true]);
  assert.equal(chips[1].calls[0].output.length, 1200);
  assert.equal(chips[2].calls[0].done, false);
  assert.equal(chips[0].name, undefined);
});

test("a call without an answer waits in a live run and is marked failed in an ended one", () => {
  const text = L(
    user("p"),
    asst(use("a", "Edit", { file_path: "/f" }), use("b", "Edit", { file_path: "/g" })),
  );
  const live = tr.chatRows(text)[1].chips[0];
  assert.equal(live.text, "Edited 2 files");
  assert.deepEqual(
    [live.calls[0].done, live.calls[0].error, live.calls[0].output],
    [false, false, ""],
  );
  const ended = tr.chatRows(text, true)[1].chips[0].calls[0];
  assert.deepEqual([ended.done, ended.error], [true, true]);
  assert.match(ended.output, /the run ended before this call returned/);
  assert.equal(
    tr.chatRows(L(user("p"), asst(use("a", "Write", {}))))[1].chips[0].text,
    "Wrote a file",
  );
});

test("readChatRows reads the file and passes on whether the run ended", async () => {
  fake.readText = () => L(user("p"), asst(use("a", "Bash", { command: "x" })));
  const rows = await tr.readChatRows("/s.jsonl", true);
  assert.equal(rows[1].chips[0].calls[0].error, true);
});
