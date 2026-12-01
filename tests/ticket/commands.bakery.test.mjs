// Bakery's writes (bk-commands, then bakers-ask-commands), now the shared ticket/commands.js: each sends the same `bakers tools` call it always did, argument for
// argument, and an error reads as before (the CLI's message, labelled with what was being done).
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { fake, log, reset, useBakery } from "../fixtures/bakery.ts";

const shared = await import("../../mods/bakers/ticket/commands.js");
const { WHAT } = shared;
// bk/commands.js's functions, as the shared writes with the Bakery's words.
const cmd = {
  transition: (ticket, state) => shared.transition(ticket, state, WHAT.bakery.transition),
  approvePlan: (ticket) => shared.transition(ticket, "working", WHAT.bakery.approvePlan),
  setFrozen: (ticket, frozen) => shared.setFrozen(ticket, frozen, WHAT.bakery.setFrozen),
  cancelRun: (ticket, reason) => shared.cancelRun(ticket, reason, WHAT.bakery.cancelRun),
  createTicket: (title, project) =>
    shared.create({ title, workflow: "bb_work", project }, WHAT.bakery.create),
  answer: (ticket, body) => shared.answer(ticket, body, WHAT.bakery.answer),
};

useBakery();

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
      ["bakers", "tools", "bakers_ticket_update", "--data", '{"ticket":"APP-1","frozen":false}'],
      ["bakers", "tools", "bakers_ticket_update", "--data", '{"ticket":"APP-1","frozen":true}'],
      [
        "bakers",
        "tools",
        "bakers_ticket_transition",
        "--data",
        '{"ticket":"APP-1","state":"review"}',
      ],
      [
        "bakers",
        "tools",
        "bakers_run_cancel",
        "--data",
        '{"ticket":"APP-1","reason":"wrong branch"}',
      ],
      [
        "bakers",
        "tools",
        "bakers_ticket_transition",
        "--data",
        '{"ticket":"APP-1","state":"working"}',
      ],
      [
        "bakers",
        "tools",
        "bakers_ticket_create",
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
      ["bakers_comment_create", '{"ticket":"APP-1","type":"comment","body":"1. A: a) one"}'],
      ["bakers_ticket_update", '{"ticket":"APP-1","labels_remove":["Question"],"frozen":false}'],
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

// --- bakers-ask-commands ---

{
  // bakers-ask/commands.js's functions, as the shared writes with the Asks' words.
  const commands = {
    answer: (ticket, body) => shared.answer(ticket, body, WHAT.asks.answer),
    approve: (ticket) => shared.transition(ticket, "working", WHAT.asks.approvePlan),
  };
  // The Asks' beforeEach answered "{}", as this file's does.
  const sent = () => log.exec.map(([c, a]) => [c, a[0], a[1], a[2], a[3]]);

  test("an answer sends the comment, then the label and freeze in one update", async () => {
    await commands.answer("APP-1", "Blue");
    assert.deepEqual(sent(), [
      [
        "bakers",
        "tools",
        "bakers_comment_create",
        "--data",
        '{"ticket":"APP-1","type":"comment","body":"Blue"}',
      ],
      [
        "bakers",
        "tools",
        "bakers_ticket_update",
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
        "bakers_ticket_transition",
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
}
