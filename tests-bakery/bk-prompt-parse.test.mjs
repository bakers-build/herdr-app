// What the chat's dialog parser (the Bakery's copy of the Asks parser) reads out of a terminal screen, a status
// report and a "# Question" comment, and the writes an answer makes.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as p from "../mods/bakery/bk/prompt-parse.js";

test("a numbered dialog gives its options, the cursor and the question above", () => {
  const s = p.parseScreen(
    "❯ do it\r\n⏺ First I read.\n⏺ Read(a.js)\n⏺ I need a choice.\n\n─────\nWhich database?\n  1. Postgres\n       the default\n❯ 2. SQLite\n  3. Other\n",
  );
  assert.deepEqual(s.options, [
    { n: 1, label: "Postgres", detail: "the default" },
    { n: 2, label: "SQLite", detail: "" },
    { n: 3, label: "Other", detail: "" },
  ]);
  assert.equal(s.cursor, 2);
  assert.equal(s.question, "Which database?");
});

test("a numbered list that breaks its count starts over, one not starting at 1 is no dialog, and a box frame is read through", () => {
  assert.deepEqual(
    p.parseScreen("1. old\n2. old2\n1. new\n2. new2\n").options.map((o) => o.label),
    ["new", "new2"],
  );
  assert.deepEqual(p.parseScreen("3. a\n4. b\n").options, []);
  assert.deepEqual(
    p.parseScreen("│ Proceed?    │\n│ ❯ 1. Yes    │\n│   2. No     │").options.map((o) => o.label),
    ["Yes", "No"],
  );
  assert.deepEqual(p.parseScreen(null), {
    options: [],
    cursor: null,
    context: "",
    question: "",
  });
});

test("the context is the agent's last sentence since the person's prompt, not a tool call", () => {
  const s = p.parseScreen(
    "❯ do it\n⏺ First I read.\n⏺ Read(a.js)\n⏺ Then I write.\n⏺ Write(a.js)\n",
  );
  assert.equal(s.context, "Then I write.");
});

test("the input box under a rule is not a sent prompt, so the context reaches back past it", () => {
  const s = p.parseScreen("❯ first\n⏺ Early note.\n─────\n❯ typing here\n");
  assert.equal(s.context, "Early note.");
  assert.equal(p.parseScreen("⏺ User answered Claude's questions\n").context, "");
});

test("a question report with choices is a DECISION with its recommended choice, without choices a QUESTION", () => {
  const d = p.parseReport({
    kind: "question",
    msg: "answer: Which db? (Postgres (recommended) · SQLite)",
  });
  assert.equal(d.kind, "DECISION");
  assert.equal(d.question, "Which db?");
  assert.deepEqual(
    d.options.map((o) => o.label),
    ["Postgres (recommended)", "SQLite"],
  );
  assert.equal(d.recommended, 0);
  assert.equal(
    p.parseReport({ kind: "question", msg: "answer: Which? (A · B)" }).recommended,
    null,
  );
  const q = p.parseReport({ kind: "question", msg: "answer: What name?" });
  assert.deepEqual([q.kind, q.question, q.options], ["QUESTION", "What name?", []]);
});

test("a permission report reads as Allow, an auth report as STOPPED, any other as UNCLEAR, none as nothing", () => {
  assert.equal(
    p.parseReport({ kind: "permission", msg: "approve Bash: rm x" }).question,
    "Allow Bash: rm x",
  );
  assert.equal(
    p.parseReport({ kind: "permission", msg: "approve running tests" }).question,
    "Allow running tests",
  );
  assert.equal(
    p.parseReport({ kind: "permission", msg: "approve running tests" }).kind,
    "APPROVAL",
  );
  assert.equal(
    p.parseReport({ kind: "auth", msg: "" }).question,
    "Logged out: run /login in the terminal.",
  );
  assert.match(p.parseReport({ kind: "auth", msg: "expired" }).question, /\(expired\)$/);
  assert.deepEqual(
    [
      p.parseReport({ kind: "weird", msg: "hm" }).question,
      p.parseReport({ kind: "weird" }).question,
      p.parseReport({ kind: "weird" }).kind,
    ],
    ["hm", "weird", "UNCLEAR"],
  );
  assert.equal(p.parseReport({ msg: "x" }), null);
  assert.equal(p.parseReport(undefined), null);
});

test("wizardOn names the open questions of a several-question dialog, null on a plain dialog", () => {
  assert.deepEqual(p.wizardOn("stuff\n← ☐ Merge  ☒ Rating  ✔ Submit →\n"), ["Merge", "Rating"]);
  assert.equal(p.wizardOn("1. Yes\n2. No"), null);
  assert.equal(p.wizardOn(null), null);
});

test("declinedOn sees a no said in the terminal since the last prompt", () => {
  assert.equal(p.declinedOn("❯ ask me\n⏺ ok\nUser declined to answer questions"), true);
  assert.equal(p.declinedOn("Request interrupted by user"), true);
  assert.equal(p.declinedOn("fine\n1. Yes\n"), false);
  assert.equal(p.declinedOn("User declined to answer\n❯ continue\n⏺ ok"), false);
  assert.equal(p.declinedOn("User declined to answer\n❯ 1. Yes\n"), true);
  assert.equal(p.declinedOn(null), false);
});

test("waiting tickets are the ones with an attention, most urgent first, then newest", () => {
  const rows = [
    { identifier: "A", attention: "review", changed: 9 },
    { identifier: "B", attention: "question", changed: 1 },
    { identifier: "C", attention: "question", changed: 5 },
    { identifier: "D", attention: "plan_ready" },
    { identifier: "E" },
  ];
  assert.deepEqual(
    p.waitingTickets({ rows }).map((r) => r.identifier),
    ["C", "B", "D", "A"],
  );
  assert.deepEqual(p.waitingTickets(null), []);
  assert.deepEqual(p.ATTENTION, ["question", "plan_ready", "review"]);
  assert.equal(p.SOURCE.plan_ready, "plan");
});

test("the agent's question is the newest comment headed # Question, else the newest comment", () => {
  const cs = [{ body: "# Question\n1. old" }, { body: "# Question\n1. new" }, { body: "thanks" }];
  assert.equal(p.questionOf(cs).body, "# Question\n1. new");
  assert.equal(p.questionOf([{ body: "a" }, { body: "b" }]).body, "b");
  assert.equal(p.questionOf([]), null);
  assert.equal(p.questionOf(null), null);
});

test("an excerpt is the first lines with text, trimmed", () => {
  assert.equal(p.excerpt("a  \r\n\nb\nc\nd", 2), "a\nb");
  assert.equal(p.excerpt(null), "");
});

test("an answer is a comment, then the Question label removed and the ticket unfrozen in one update; approval moves it to working", () => {
  assert.deepEqual(p.answerCalls("T-1", "yes"), [
    ["tool_api__bakers_comment_create", { ticket: "T-1", type: "comment", body: "yes" }],
    [
      "tool_api__bakers_ticket_update",
      { ticket: "T-1", labels_remove: ["Question"], frozen: false },
    ],
  ]);
  assert.deepEqual(p.approveCall("T-1"), [
    "tool_api__bakers_ticket_transition",
    { ticket: "T-1", state: "working" },
  ]);
});

test("a # Question comment is read as questions with lettered choices, wrapped text and the recommended note", () => {
  const qs = p.parseQuestion(
    "# Question\n\n1. **Name.** What should the\n   tool be called?\n   - a) cli (**recommended**: it is safest)\n   - b) kit (recommended)\n   - c) lib - (**recommended**)\n   - d) plain\n2. Which colour?\n   - a) red\n\nAnswer in a comment, then remove it.",
  );
  assert.equal(qs.length, 2);
  assert.deepEqual(
    [qs[0].n, qs[0].title, qs[0].text],
    [1, "Name", "What should the tool be called?"],
  );
  const [a, b, c, d] = qs[0].options;
  assert.deepEqual([a.label, a.detail, a.recommended], ["cli", "it is safest", true]);
  assert.deepEqual([b.label, b.recommended], ["kit", true]);
  assert.deepEqual([c.label, c.recommended], ["lib", true]);
  assert.deepEqual([d.key, d.label, d.recommended], ["d", "plain", false]);
  assert.deepEqual([qs[1].title, qs[1].text], ["Which colour?", ""]);
  assert.deepEqual(p.parseQuestion("- a) stray\n"), []);
  assert.deepEqual(p.parseQuestion(null), []);
});

test("the answer comment lists the picked choices and the note, leaving out a question with no pick", () => {
  const qs = p.parseQuestion("1. **A.** x\n   - a) one\n2. **B.** y\n   - a) two\n");
  assert.equal(
    p.answerBody(qs, { 1: "a", 2: "a" }, " because "),
    "1. A: a) one\n2. B: a) two\n\nbecause",
  );
  assert.equal(p.answerBody(qs, { 1: "a" }, "  "), "1. A: a) one");
  assert.equal(p.answerBody(qs, {}), "");
});

test("a long path in a label is shortened in the middle, a short or a few-part one is left alone", () => {
  const long = `/Users/me/.cache/bakers/agent-homes/claude/x/plugins/bb-workflow/references`;
  assert.equal(p.midPath(`see ${long} now`), "see /Users/me/…/bb-workflow/references now");
  const few = `/Users/me/${"x".repeat(60)}`;
  assert.equal(p.midPath(few), few);
  assert.equal(p.midPath(null), "");
});
