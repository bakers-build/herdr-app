import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import {
  parseScreen,
  parseReport,
  waitingTickets,
  questionOf,
  excerpt,
} from "../mods/bakers-ask/parse.js";
import * as commands from "../mods/bakers-ask/commands.js";
import { world, unworld, res } from "./bakers-world.mjs";

afterEach(unworld);

test("parseReport reads a Claude Code permission and a decision", () => {
  assert.equal(
    parseReport({ kind: "permission", msg: "approve Bash: npm test" }).question,
    "Allow Bash: npm test",
  );
  const d = parseReport({
    kind: "question",
    msg: "answer: Which DB? (Postgres (Recommended) · SQLite)",
  });
  assert.equal(d.kind, "DECISION");
  assert.deepEqual(
    d.options.map((o) => o.label),
    ["Postgres (Recommended)", "SQLite"],
  );
  assert.equal(d.recommended, 0);
});

test("parseScreen takes the numbered dialog and its question line", () => {
  const s = parseScreen(
    "Do you want to proceed?\n❯ 1. Yes\n  2. Yes, and don't ask again\n  3. No",
  );
  assert.deepEqual(
    s.options.map((o) => o.n),
    [1, 2, 3],
  );
  assert.equal(s.cursor, 1);
  assert.equal(s.question, "Do you want to proceed?");
});

test("waitingTickets keeps question, plan_ready and review, most urgent first, then newest", () => {
  const rows = [
    { identifier: "A-1", attention: "review", changed: 3 },
    { identifier: "A-2", attention: null, changed: 9 },
    { identifier: "A-3", attention: "question", changed: 1 },
    { identifier: "A-4", attention: "review", changed: 5 },
    { identifier: "A-5", attention: "plan_ready", changed: 2 },
  ];
  assert.deepEqual(
    waitingTickets({ rows }).map((r) => r.identifier),
    ["A-3", "A-5", "A-4", "A-1"],
  );
  assert.deepEqual(waitingTickets(undefined), []);
});

test("questionOf takes the newest '# Question' comment, else the newest", () => {
  const q = { body: "# Question\n1. Which?" };
  assert.equal(questionOf([{ body: "older" }, q, { body: "a later remark" }]), q);
  assert.equal(questionOf([{ body: "x" }, { body: "y" }]).body, "y");
  assert.equal(questionOf([]), null);
});

test("excerpt keeps the first lines with text", () => {
  assert.equal(excerpt("# T\n\n a\nb\nc", 2), "# T\n a");
});

test("an answer is a comment, then Question off and unfrozen; approve moves to working", async () => {
  const { fake, log, reset } = await import("herdr");
  reset();
  fake.exec = () => ({ code: 0, stdout: "{}", stderr: "" });
  await commands.answer("HERDRAPP-12", "Yes");
  await commands.approve("X-1");
  assert.deepEqual(
    log.exec.map(([c, a]) => [c, a[0], a[1], a[2], a[3]]),
    [
      [
        "bakers",
        "tools",
        "tool_api__bakers_comment_create",
        "--data",
        '{"ticket":"HERDRAPP-12","type":"comment","body":"Yes"}',
      ],
      [
        "bakers",
        "tools",
        "tool_api__bakers_ticket_update",
        "--data",
        '{"ticket":"HERDRAPP-12","labels_remove":["Question"],"frozen":false}',
      ],
      [
        "bakers",
        "tools",
        "tool_api__bakers_ticket_transition",
        "--data",
        '{"ticket":"X-1","state":"working"}',
      ],
    ],
  );
});

// The panel with the stubbed app: a question card reads its comment and an answer builds the two writes.
test("the panel shows a bakers question and answers it with a comment, then unfreezes", async () => {
  const { fake, log, reset } = await import("herdr");
  const { byId, textOf } = await import("gpui-kit");
  const { fakeCx } = await import("./fake-cx.mjs");
  const { default: Asks } = await import("../mods/bakers-ask/main.js");
  reset();
  fake.shared["bakers.tickets"] = {
    at: 1,
    rows: [
      {
        identifier: "HERDRAPP-12",
        title: "Test readme",
        state: "plan",
        project: { name: "herdr-app" },
        attention: "question",
        changed: Date.now(),
      },
      { identifier: "HERDRAPP-13", title: "Other", attention: null },
    ],
  };
  world(
    () => ({
      data: [
        res("bb_comment--bb_comment", "c1", {
          bb_comment_type: "comment",
          body: "# Question\n1. Which colour?",
          created: "2026-12-01T10:00:00Z",
        }),
      ],
    }),
    (_cmd, args) => {
      const data = JSON.parse(args[args.indexOf("--data") + 1]);
      return { code: 0, stdout: JSON.stringify({ ok: true, data }), stderr: "" };
    },
  );
  const cx = fakeCx();
  const v = new Asks();
  v.init({}, cx);
  // The comments load from the panel's first timer, not from render.
  for (const tm of cx.timers.filter((x) => x.once)) tm.f(cx);
  await cx.settle();
  let el = v.render(cx);
  assert.match(textOf(el), /HERDRAPP-12/);
  assert.match(textOf(el), /Which colour\?/);
  assert.doesNotMatch(textOf(el), /HERDRAPP-13/);
  const k = v.key(fake.shared["bakers.tickets"].rows[0]);
  byId(el, `answer-${k}`)._h.on_click(null, cx);
  v.reply.set_value("Blue");
  el = v.render(cx);
  byId(el, `send-${k}`)._h.on_click(null, cx);
  await cx.settle();
  const writes = log.exec.map(([, a]) => a[1]).filter((t) => t?.startsWith("tool_api__"));
  assert.deepEqual(writes, ["tool_api__bakers_comment_create", "tool_api__bakers_ticket_update"]);
  assert.doesNotMatch(textOf(v.render(cx)), /Which colour\?/);
});

test("parseQuestion reads a # Question comment's questions and choices; answerBody writes the picks", async () => {
  const { parseQuestion, answerBody } = await import("../mods/bakers-ask/parse.js");
  const body =
    '# Question\n\n1. **Greeting.** Hello or Moin?\n   - a) "Moin" (**recommended**: it fits)\n   - b) "Hello"\n2. **Qualification approval.** Fit?\n   - a) Yes, approve and move to plan (**recommended**)\n   - b) No, name what should change\n\nAnswer in a comment, then remove the label *Question* and unfreeze the ticket.';
  const qs = parseQuestion(body);
  assert.equal(qs.length, 2);
  assert.deepEqual(
    qs[0].options.map((o) => [o.key, o.label, o.recommended]),
    [
      ["a", '"Moin"', true],
      ["b", '"Hello"', false],
    ],
  );
  assert.equal(qs[0].options[0].detail, "it fits");
  assert.equal(
    answerBody(qs, { 1: "b", 2: "a" }, "thanks"),
    '1. Greeting: b) "Hello"\n2. Qualification approval: a) Yes, approve and move to plan\n\nthanks',
  );
});

test("midPath shortens a long path in the middle and leaves short text alone", async () => {
  const { midPath } = await import("../mods/bakers-ask/parse.js");
  assert.equal(
    midPath(
      "Yes, allow reading from /Users/pascalglass/.cache/bakers/agent-homes/claude/31b14a6faf8cc524/plugins/cache/bakers/bakers/0.87.0/skills/bb-workflow/references during this session",
    ),
    "Yes, allow reading from /Users/pascalglass/…/bb-workflow/references during this session",
  );
  assert.equal(midPath("Yes"), "Yes");
  assert.equal(midPath("/Users/me/short/path"), "/Users/me/short/path");
});

// VOLKSTHEAT-1 (2026-12-01): a dialog of two questions (Merge, Rating) only said "Answer them in the terminal".
test("several questions in one dialog: Answer in the run opens the run, whose chat card takes them", async () => {
  const { fake, reset, theme } = await import("herdr");
  const { byId, textOf } = await import("gpui-kit");
  const { default: Asks } = await import("../mods/bakers-ask/main.js");
  reset();
  const v = new Asks();
  const ask = {
    id: "a1",
    address: "t2w",
    ticket: "VOLKSTHEAT-1",
    kind: "DECISION",
    wizard: true,
    options: [],
    state: "pending",
    question: "2 questions in one dialog: Merge · Rating.",
    detected_at: Date.now(),
  };
  const card = v.agentCard(ask, theme(), Date.now(), []);
  assert.match(textOf(card), /2 questions in one dialog: Merge · Rating\./);
  byId(card, "run-a1")._h.on_click(null, null);
  assert.equal(fake.shared["bakers.open.request"], "VOLKSTHEAT-1#run");
  assert.equal(
    byId(v.agentCard({ ...ask, address: "cli:w1:p2" }, theme(), Date.now(), []), "run-a1"),
    null,
    "a herdr CLI run: Show in herdr",
  );
});
