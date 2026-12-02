// What the Asks parser reads out of a terminal screen, a status report and a "# Question" comment: the cases of
// bakers-ask-parse, then bk-prompt-parse (its wizardOn case is the first file's, kept once), then the parse cases of
// bakers-ask and bakers-ask-repository.
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { res, unworld, useBakery, world } from "../fixtures/bakery.ts";

const ticketRepo = await import("../../mods/bakers/ticket/repository.js");
const p = await import("../../mods/bakers/ask/model.js");
const {
  parseScreen,
  parseReport,
  wizardOn,
  declinedOn,
  parseQuestion,
  answerBody,
  midPath,
  waitingTickets,
  questionOf,
  excerpt,
} = p;

useBakery();
afterEach(unworld);

// --- bakers-ask-parse ---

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

// --- bk-prompt-parse ---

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

test("the context is the agent's last sentence since the person's prompt, not a tool call (bk)", () => {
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

// --- bakers-ask, parse cases ---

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

test("parseQuestion reads a # Question comment's questions and choices; answerBody writes the picks", async () => {
  const { parseQuestion, answerBody } = await import("../../mods/bakers/ask/model.js");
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
  const { midPath } = await import("../../mods/bakers/ask/model.js");
  assert.equal(
    midPath(
      "Yes, allow reading from /Users/pascalglass/.cache/bakers/agent-homes/claude/31b14a6faf8cc524/plugins/cache/bakers/bakers/0.87.0/skills/bb-workflow/references during this session",
    ),
    "Yes, allow reading from /Users/pascalglass/…/bb-workflow/references during this session",
  );
  assert.equal(midPath("Yes"), "Yes");
  assert.equal(midPath("/Users/me/short/path"), "/Users/me/short/path");
});

// --- bakers-ask-repository, parse case ---

{
  /** The Asks' comments(ticket, type, newest): one type. */
  const comments = (ticket, type, newest) => ticketRepo.bakeryComments(ticket, [type], newest);

  const c = (id, type, created, body, n = Number(id.slice(1))) =>
    res("bb_comment--bb_comment", id, {
      bb_comment_type: type,
      created,
      body,
      author_name: "pg",
      drupal_internal__id: n,
    });
  const T = "2026-12-01T09:00:00+00:00";
  /** A server for comments: the typed ones to an IN search, the untyped to an IS NULL one, a ticket search to `exists`. */
  const server = ({ typed = [], untyped = [], exists = true }) =>
    world((u) =>
      u.includes("/bb_ticket/")
        ? { data: exists ? [res("bb_ticket--bb_ticket", "u1", { identifier: "APP-1" })] : [] }
        : { data: u.includes("IS NULL") ? untyped : typed },
    );

  test("the newest question of equal timestamps is the higher id", async () => {
    server({
      typed: [
        c("c10", "comment", T, "# Question\nnew", 10),
        c("c9", "comment", T, "# Question\nold", 9),
      ],
    });
    assert.equal(questionOf(await comments("APP-1", "comment", 5)).body, "# Question\nnew");
  });
}
