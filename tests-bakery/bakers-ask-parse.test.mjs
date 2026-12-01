// What the Asks parser reads out of a terminal screen, a status report and a "# Question" comment.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseScreen,
  parseReport,
  wizardOn,
  declinedOn,
  parseQuestion,
  answerBody,
  midPath,
  waitingTickets,
} from "../mods/bakers-ask/parse.js";

test("a numbered list that breaks its count starts over, and one not starting at 1 is no dialog", () => {
  const s = parseScreen("Notes:\n 3. not a dialog\n\nPick one?\n1. A\n2. B\n");
  assert.deepEqual(
    s.options.map((o) => o.n),
    [1, 2],
  );
  assert.equal(s.question, "Pick one?");
  assert.deepEqual(parseScreen("1. A\n2. B\n5. stray\n").options, []);
  const t = parseScreen("1. old list\n2. old\n1. new list\n2. new\n");
  assert.deepEqual(
    t.options.map((o) => o.label),
    ["new list", "new"],
  );
});

test("an option's detail is the indented line under it, and the cursor marks the chosen one", () => {
  const s = parseScreen("Which?\n  1. Postgres\n       the default\n❯ 2. SQLite\n");
  assert.equal(s.options[0].detail, "the default");
  assert.equal(s.options[1].detail, "");
  assert.equal(s.cursor, 2);
});

test("a dialog boxed in │ lines is read through its frame", () => {
  const s = parseScreen(
    "│ Proceed?             │\n│ ❯ 1. Yes             │\n│   2. No              │",
  );
  assert.deepEqual(
    s.options.map((o) => o.label),
    ["Yes", "No"],
  );
});

test("the context is the agent's last sentence since the person's prompt, not a tool call", () => {
  const s = parseScreen("❯ do it\n⏺ First I read.\n⏺ Read(a.js)\n⏺ Then I write.\n⏺ Write(a.js)\n");
  assert.equal(s.context, "Then I write.");
  assert.equal(parseScreen("⏺ User answered Claude's questions").context, "");
  assert.equal(parseScreen(null).context, "");
});

test("a status report that asks a question without choices is a QUESTION; a decision with no recommendation has none", () => {
  const q = parseReport({ kind: "question", msg: "answer: What is the name?" });
  assert.equal(q.kind, "QUESTION");
  assert.equal(q.question, "What is the name?");
  assert.equal(parseReport({ kind: "question", msg: "answer: Which? (A · B)" }).recommended, null);
});

test("a permission report that does not read 'approve X: y' is still shown as Allow ...", () => {
  assert.equal(
    parseReport({ kind: "permission", msg: "approve running tests" }).question,
    "Allow running tests",
  );
});

test("a logged-out agent is STOPPED and says to run /login, with its message", () => {
  assert.equal(
    parseReport({ kind: "auth", msg: "" }).question,
    "Logged out: run /login in the terminal.",
  );
  assert.match(parseReport({ kind: "auth", msg: "token expired" }).question, /\(token expired\)$/);
  assert.equal(parseReport({ kind: "auth", msg: "" }).kind, "STOPPED");
});

test("an unknown report kind is UNCLEAR with its message or its name; no report is nothing", () => {
  assert.equal(parseReport({ kind: "weird", msg: "hm" }).question, "hm");
  assert.equal(parseReport({ kind: "weird" }).question, "weird");
  assert.equal(parseReport({ kind: "weird" }).kind, "UNCLEAR");
  assert.equal(parseReport({ msg: "x" }), null);
  assert.equal(parseReport(null), null);
});

test("wizardOn names the questions of a several-question dialog and skips the answered ones", () => {
  const screen = "stuff\n← ☐ Merge  ☒ Rating  ✔ Submit →\n";
  assert.deepEqual(wizardOn(screen), ["Merge", "Rating"]);
  assert.equal(wizardOn("1. Yes\n2. No"), null);
  assert.equal(wizardOn(null), null);
});

test("declinedOn sees a no said in the terminal since the person's last prompt", () => {
  assert.equal(declinedOn("❯ ask me\n⏺ ok\nUser declined to answer questions"), true);
  assert.equal(declinedOn("Request interrupted by user"), true);
  assert.equal(declinedOn("fine\n1. Yes\n"), false);
  assert.equal(declinedOn("User declined to answer\n❯ continue\n⏺ ok"), false);
  assert.equal(declinedOn(null), false);
});

test("waitingTickets ignores a ticket without attention and a missing changed time", () => {
  const rows = [
    { identifier: "A", attention: "question" },
    { identifier: "B", attention: "question", changed: 5 },
  ];
  assert.deepEqual(
    waitingTickets({ rows }).map((r) => r.identifier),
    ["B", "A"],
  );
});

test("a # Question comment's text that wraps onto a line is joined into the question", () => {
  const qs = parseQuestion(
    "# Question\n\n1. **Name.** What should the\n   tool be called?\n   - a) cli\n   - b) kit\n\nAnswer in a comment, then remove it.",
  );
  assert.equal(qs.length, 1);
  assert.equal(qs[0].text, "What should the tool be called?");
  assert.deepEqual(
    qs[0].options.map((o) => o.key),
    ["a", "b"],
  );
});

test("a question without a bold title takes its whole line as the title; a choice before any question is skipped", () => {
  const qs = parseQuestion("- a) stray\n1. Which colour?\n   - a) red\n");
  assert.equal(qs[0].title, "Which colour?");
  assert.equal(qs[0].text, "");
  assert.equal(qs[0].options.length, 1);
  assert.deepEqual(parseQuestion(null), []);
});

test("a choice's recommended note becomes its detail, in either spelling", () => {
  const qs = parseQuestion(
    "1. **Pick.** Which?\n   - a) Yes (**recommended**: it is safest)\n   - b) No (recommended)\n   - c) Maybe - (**recommended**)\n",
  );
  const [a, b, c] = qs[0].options;
  assert.deepEqual([a.label, a.detail, a.recommended], ["Yes", "it is safest", true]);
  assert.deepEqual([b.label, b.recommended], ["No", true]);
  assert.deepEqual([c.label, c.recommended], ["Maybe", true]);
});

test("answerBody leaves out a question with no pick and a blank note", () => {
  const qs = parseQuestion("1. **A.** x\n   - a) one\n2. **B.** y\n   - a) two\n");
  assert.equal(answerBody(qs, { 1: "a" }, "  "), "1. A: a) one");
  assert.equal(answerBody(qs, {}), "");
});

test("midPath leaves a long path with few parts alone", () => {
  const p = `/Users/me/${"x".repeat(60)}`;
  assert.equal(midPath(p), p);
  assert.equal(midPath(null), "");
});
