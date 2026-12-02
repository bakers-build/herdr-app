// The "Since you left" card's words and counts: the since.test.mjs cases without the chat view.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  span,
  words,
  about,
  arrive,
  sinceLeft,
  countLine,
  AWAY_MS,
} from "../../../mods/bakers/chat/presenter/since.js";

const MIN = 60000;
const gline = (extra = {}) => ({
  type: "glance",
  terminal: "t1",
  agent: "claude",
  path: "/logs/s.jsonl",
  id: "a3",
  edited: 5,
  commands: 2,
  tests: "passed",
  test: "pytest",
  ...extra,
});

test("since: the words of the counts", () => {
  assert.deepEqual(
    [span(47 * MIN), span(MIN), span(3 * 60 * MIN), span(50 * 60 * MIN)],
    ["47 minutes", "1 minute", "3 hours", "2 days"],
  );
  assert.equal(words("Two words. And `three` more — yes"), 6);
  assert.equal(words("測試通過 ok"), 5, "each CJK character counts as a word");
  assert.deepEqual(
    [about(7), about(64), about(1912), about(23456)],
    ["10", "60", "1,900", "23,000"],
  );
});

test("since: a card only after 5 minutes away, and only when the agent wrote more", () => {
  const now = 100 * MIN;
  assert.equal(arrive("t1", null, gline(), now), null, "a chat never opened before");
  assert.equal(arrive("t1", { id: "a3", at: 0 }, gline(), now), null, "nothing new");
  assert.equal(
    arrive("t1", { id: "a1", at: now - AWAY_MS + 1 }, gline(), now),
    null,
    "away too short",
  );
  assert.deepEqual(arrive("t1", { id: "a1", at: now - 47 * MIN }, gline(), now), {
    address: "t1",
    from: now - 47 * MIN,
    back: now,
  });
});

test("since: counts the agent's messages that came while away; names the owner's last message", () => {
  const rows = [
    { id: "u0", k: "user", text: "Old one", ts: 1 * MIN },
    { id: "a0", k: "assistant", text: "seen before", ts: 2 * MIN },
    { id: "n1", k: "user", from: "t2 docs-writer", text: "a note from an agent", ts: 9 * MIN },
    { id: "u1", k: "user", text: "\nFix the importer\nand the tests", ts: 10 * MIN },
    { id: "a1", k: "assistant", text: "one two three", ts: 20 * MIN },
    { id: "t1", k: "tools", chips: [], ts: 21 * MIN },
    { id: "a2", k: "assistant", text: "four five", ts: 30 * MIN },
    { id: "a3", k: "assistant", text: "after the owner came back", ts: 70 * MIN },
  ];
  const s = sinceLeft(rows, { address: "t1", from: 12 * MIN, back: 59 * MIN }, gline());
  assert.deepEqual([s.away, s.messages, s.words], ["47 minutes", 2, 5]);
  assert.equal(s.facts, "Edited 5 files · pytest passed after the last edit");
  assert.deepEqual([s.said.id, s.said.text], ["u1", "Fix the importer"]);
  assert.match(s.said.at, /^\d\d:\d\d$/);
  assert.equal(countLine(s), "You were away 47 minutes · 2 new messages · about 10 words");
  assert.match(
    countLine(sinceLeft([], { from: 0, back: 6 * MIN }, null)),
    /^You were away 6 minutes · no new message/,
  );
});
