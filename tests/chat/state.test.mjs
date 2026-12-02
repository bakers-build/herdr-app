// chat/state openRunLog: the public way to an ended or herdr CLI run's log (bk/data.js openDetail's log part).
import { test } from "node:test";
import assert from "node:assert/strict";
import { fake, log, chatLogOf, useBakery } from "../fixtures/bakery.ts";

const { openRunLog, KEY_CHAT_LOG_REV, textScale } = await import("../../mods/bakers/chat/state.js");

useBakery();

const ok = (stdout = "") => ({ code: 0, stdout, stderr: "" });
const row = (extra = {}) => ({
  identifier: "APP-1",
  title: "Fix it",
  branch: "feat/x",
  run: { number: 4 },
  cli: null,
  ...extra,
});

test("a found log becomes the chat's log, its words as bk/data.js wrote them", async () => {
  fake.exec = () => ok("/h/s.jsonl\n");
  assert.equal(await openRunLog(row(), "Ready for review"), true);
  assert.deepEqual(chatLogOf(), {
    identifier: "APP-1",
    path: "/h/s.jsonl",
    waits: true,
    live: false,
    title: "APP-1 · Fix it · run #4 · ended, its log",
    note: "APP-1: Ready for review. The run has ended; its agent cannot take a reply.",
  });
  assert.equal(KEY_CHAT_LOG_REV, "bakery.chat.log.rev");
  // Only the revision is shared: the time the log was set.
  assert.deepEqual(
    log.shared.map(([k, v]) => [k, typeof v]),
    [[KEY_CHAT_LOG_REV, "number"]],
  );
  await openRunLog(row({ run: null, cli: { pane: "p1", status: "idle", cwd: "/w/feat/x" } }), null);
  assert.deepEqual(chatLogOf(), {
    identifier: "APP-1",
    path: "/h/s.jsonl",
    waits: false,
    live: true,
    title: "APP-1 · Fix it · herdr CLI p1, read from its log",
    note: "APP-1 runs in the herdr CLI (p1). Answer it under Ask.",
  });
});

test("no log is false and writes nothing; a branchless ticket has none", async () => {
  fake.exec = () => ok("");
  assert.equal(await openRunLog(row(), null), false);
  assert.equal(await openRunLog(row({ branch: null }), null), false);
  assert.deepEqual(log.shared, []);
});

test("a failed lookup rejects and writes nothing", async () => {
  fake.exec = () => {
    throw new Error("boom");
  };
  await assert.rejects(openRunLog(row(), null), /boom/);
  assert.deepEqual(log.shared, []);
});

test("the chat's text scale follows text_size over 16 px", () => {
  assert.equal(textScale(), 1);
  fake.shared["bakery.config"] = { file: { text_size: "large" }, bad: false, text: "" };
  assert.equal(textScale(), 18 / 16);
});
