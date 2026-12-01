// Bakery's writes live in bk/commands.js: each sends the same `bakers tools` call it always did, argument for
// argument, and an error reads as before (the CLI's message, labelled with what was being done).
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { fake, log, reset } from "./stub/herdr.mjs";
import * as cmd from "../mods/bakery/bk/commands.js";

const ok = (out = {}) => ({ code: 0, stdout: JSON.stringify(out), stderr: "" });
beforeEach(() => {
  reset();
  fake.exec = () => ok();
});

test("each write sends one `bakers tools` call with its arguments, key for key", async () => {
  await cmd.setFrozen("APP-1", false);
  await cmd.setFrozen("APP-1", true);
  await cmd.transition("APP-1", "review");
  await cmd.cancelRun("APP-1", "wrong branch");
  await cmd.approvePlan("APP-1");
  await cmd.createTicket("Fix it", "p1");
  assert.deepEqual(
    log.exec.map(([c, a]) => [c, ...a]),
    [
      [
        "bakers",
        "tools",
        "tool_api__bakers_ticket_update",
        "--data",
        '{"ticket":"APP-1","frozen":false}',
      ],
      [
        "bakers",
        "tools",
        "tool_api__bakers_ticket_update",
        "--data",
        '{"ticket":"APP-1","frozen":true}',
      ],
      [
        "bakers",
        "tools",
        "tool_api__bakers_ticket_transition",
        "--data",
        '{"ticket":"APP-1","state":"review"}',
      ],
      [
        "bakers",
        "tools",
        "tool_api__bakers_run_cancel",
        "--data",
        '{"ticket":"APP-1","reason":"wrong branch"}',
      ],
      [
        "bakers",
        "tools",
        "tool_api__bakers_ticket_transition",
        "--data",
        '{"ticket":"APP-1","state":"working"}',
      ],
      [
        "bakers",
        "tools",
        "tool_api__bakers_ticket_create",
        "--data",
        '{"title":"Fix it","workflow":"bb_work","project":"p1"}',
      ],
    ],
  );
});

test("an answer is a comment, then Question off and unfrozen, in that order", async () => {
  await cmd.answer("APP-1", "1. A: a) one");
  assert.deepEqual(
    log.exec.map(([, a]) => [a[1], a[3]]),
    [
      [
        "tool_api__bakers_comment_create",
        '{"ticket":"APP-1","type":"comment","body":"1. A: a) one"}',
      ],
      [
        "tool_api__bakers_ticket_update",
        '{"ticket":"APP-1","labels_remove":["Question"],"frozen":false}',
      ],
    ],
  );
});

test("a write returns the tool's parsed result, and a failure names what was being done", async () => {
  fake.exec = () => ok(["created", JSON.stringify({ identifier: "APP-9" })]);
  assert.deepEqual(await cmd.createTicket("T", "p1"), { identifier: "APP-9" });
  fake.exec = () => ({ code: 1, stdout: "", stderr: JSON.stringify({ error: { message: "no" } }) });
  await assert.rejects(
    cmd.approvePlan("APP-1"),
    (e) => e.message === "no" && e.tool === "approve plan",
  );
  await assert.rejects(cmd.answer("APP-1", "x"), (e) => e.tool === "answer");
  await assert.rejects(
    cmd.setFrozen("APP-1", true),
    (e) => e.tool === "tool_api__bakers_ticket_update",
  );
  let n = 0;
  fake.exec = () => (++n === 1 ? ok() : { code: 1, stdout: "", stderr: "stop" });
  await assert.rejects(cmd.answer("APP-1", "x"), (e) => e.tool === "unfreeze");
});
