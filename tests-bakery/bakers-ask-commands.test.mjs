// bakers-ask's writes live in commands.js: an answer is a comment, then Question off and unfrozen; an approval moves the
// ticket to working. The same `bakers tools` calls the cards always sent.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { fake, log, reset } from "./stub/herdr.mjs";
import * as commands from "../mods/bakers-ask/commands.js";

beforeEach(() => {
  reset();
  fake.exec = () => ({ code: 0, stdout: "{}", stderr: "" });
});
const sent = () => log.exec.map(([c, a]) => [c, a[0], a[1], a[2], a[3]]);

test("an answer sends the comment, then the label and freeze in one update", async () => {
  await commands.answer("APP-1", "Blue");
  assert.deepEqual(sent(), [
    [
      "bakers",
      "tools",
      "tool_api__bakers_comment_create",
      "--data",
      '{"ticket":"APP-1","type":"comment","body":"Blue"}',
    ],
    [
      "bakers",
      "tools",
      "tool_api__bakers_ticket_update",
      "--data",
      '{"ticket":"APP-1","labels_remove":["Question"],"frozen":false}',
    ],
  ]);
});

test("an approval moves the ticket to working", async () => {
  await commands.approve("APP-1");
  assert.deepEqual(sent(), [
    [
      "bakers",
      "tools",
      "tool_api__bakers_ticket_transition",
      "--data",
      '{"ticket":"APP-1","state":"working"}',
    ],
  ]);
});

test("a failing first write stops the answer, so the second is not sent", async () => {
  fake.exec = () => ({ code: 1, stdout: "", stderr: "refused" });
  await assert.rejects(commands.answer("APP-1", "Blue"), /refused/);
  assert.equal(log.exec.length, 1);
});
