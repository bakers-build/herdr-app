// Copied from tests-bakery/cards.test.mjs (plan map M5), with bug fix B1's card-time flip cases.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  fake,
  log,
  reset,
  textOf,
  byId,
  fakeCx,
  agent,
  space,
  useBakery,
} from "../../fixtures/bakery.ts";

const { Cards, wanted, answersFor, draftFor, typeable, pasteAnswer } = await import(
  "../../../mods/bakers/chat/view/cards.js"
);

useBakery();

const jl = (...lines) => ({
  code: 0,
  stdout: `${lines.map((l) => JSON.stringify(l)).join("\n")}\n`,
  stderr: "",
});
const header = (command) => ({
  type: "header",
  protocol: 1,
  sidecar: "0.1.0",
  command,
});
const end = { type: "end", ok: true };
const T = new Proxy({}, { get: (_t, k) => `#${k}` });
const approval = {
  type: "card",
  kind: "approval",
  request: "toolu_1",
  title: "Bash command",
  command: "rm -rf build",
  tool: "Bash",
};
const question = {
  type: "card",
  kind: "question",
  request: "toolu_q",
  unread: 0,
  question: {
    toolUseId: "toolu_q",
    state: "pending",
    delivery: "picker",
    questions: [
      {
        id: "a",
        header: "Color",
        text: "Pick a color?",
        multi: false,
        options: [{ label: "Red", detail: "warm", recommended: true }, { label: "Blue" }],
      },
      {
        id: "b",
        header: "Sizes",
        text: "Which sizes?",
        multi: true,
        options: [{ label: "S" }, { label: "M" }, { label: "L" }],
      },
    ],
  },
};

let cardNow, acts;
beforeEach(() => {
  reset();
  acts = [];
  cardNow = approval;
  fake.spaces = [space()];
  fake.agents = [agent("t1", "blocked")];
  fake.exec = (_c, args) => {
    if (args[0] === "card") return jl(header("card"), cardNow ?? { type: "card" }, end);
    if (args[0] === "approve" || args[0] === "answer") {
      acts.push(args);
      const r = fake.result ?? "sent";
      if (r === "sent") cardNow = null;
      return jl(header(args[0]), { type: "done", result: r, message: fake.message ?? null }, end);
    }
    return jl(header(args[0]), end);
  };
});

test("wanted: a blocked agent, or a log that ends with a pending call", () => {
  assert.equal(wanted(agent("t", "blocked"), []), true);
  assert.equal(wanted(agent("t", "working"), [{ k: "perm", perm: { state: "pending" } }]), true);
  assert.equal(wanted(agent("t", "working"), [{ k: "perm", perm: { state: "resolved" } }]), false);
  assert.equal(
    wanted(agent("t", "idle"), [
      { k: "question", question: { state: "pending" } },
      { k: "perm", perm: { state: "resolved" } },
    ]),
    false,
  );
  assert.equal(wanted(null, []), false);
});

test("answersFor: one per question, picks sorted, other text; null while one is empty", () => {
  const q = question.question;
  assert.equal(answersFor(q, new Map([[0, new Set([0])]]), new Map()), null);
  assert.deepEqual(
    answersFor(
      q,
      new Map([
        [0, new Set([0])],
        [1, new Set([2, 0])],
      ]),
      new Map(),
    ),
    [{ picks: [0] }, { picks: [0, 2] }],
  );
  assert.deepEqual(answersFor(q, new Map([[0, new Set([1])]]), new Map([[1, " XL "]])), [
    { picks: [1] },
    { picks: [], other: "XL" },
  ]);
});

test("approval card: Allow once sends approve --allow with the card's request, then the card goes", async () => {
  const cx = fakeCx();
  const c = new Cards();
  await c.poll(cx, "t1", true);
  const el = c.view("t1", T);
  assert.match(textOf(el), /Bash command.*rm -rf build/);
  byId(el, "card-allow")._h.on_click({}, cx);
  await cx.settle();
  assert.deepEqual(acts[0].slice(0, 6), [
    "approve",
    "--terminal",
    "t1",
    "--request",
    "toolu_1",
    "--allow",
  ]);
  assert.equal(c.view("t1", T), null);
});

test("Deny sends --deny; a changed card shows the new one with a note", async () => {
  const cx = fakeCx();
  const c = new Cards();
  await c.poll(cx, "t1", true);
  fake.result = "changed";
  const later = { ...approval, request: "toolu_2", command: "git push" };
  const exec0 = fake.exec;
  fake.exec = (cmd, args) => {
    const r = exec0(cmd, args);
    if (args[0] === "approve") cardNow = later;
    return r;
  };
  byId(c.view("t1", T), "card-deny")._h.on_click({}, cx);
  await cx.settle();
  assert.ok(acts[0].includes("--deny"));
  const el = c.view("t1", T);
  assert.match(textOf(el), /git push/);
  assert.match(textOf(byId(el, "card-note")), /changed on screen/);
});

test("question card: one question at a time; a one-choice pick goes on; Back; Send answer on the last", async () => {
  cardNow = question;
  const cx = fakeCx();
  const c = new Cards();
  await c.poll(cx, "t1", true);
  let el = c.view("t1", T);
  assert.match(textOf(el), /question 1 of 2.*Pick a color\?.*Red.*Recommended/);
  assert.doesNotMatch(textOf(el), /Which sizes/);
  assert.equal(
    byId(el, "card-next")._h.on_click,
    undefined,
    "Next is off until the question has an answer",
  );
  byId(el, "card-q0-o1")._h.on_click({}, cx);
  el = c.view("t1", T);
  assert.match(textOf(el), /question 2 of 2.*Which sizes\?/);
  byId(el, "card-back")._h.on_click({}, cx);
  await cx.settle();
  assert.match(textOf(c.view("t1", T)), /Pick a color/);
  byId(c.view("t1", T), "card-dot-1")._h.on_click({}, cx);
  el = c.view("t1", T);
  assert.equal(
    byId(el, "card-answer")._h.on_click,
    undefined,
    "Send is off until each question has an answer",
  );
  byId(el, "card-q1-o0")._h.on_click({}, cx);
  byId(c.view("t1", T), "card-q1-o2")._h.on_click({}, cx);
  byId(c.view("t1", T), "card-answer")._h.on_click({}, cx);
  await cx.settle();
  const i = acts[0].indexOf("--answers");
  assert.deepEqual(JSON.parse(acts[0][i + 1]), [{ picks: [1] }, { picks: [0, 2] }]);
  assert.ok(acts[0].includes("toolu_q"));
});

test("a question with unread ones: Show all reads every question (card --all), then Send answer shows", async () => {
  const first = {
    ...question,
    unread: 1,
    question: {
      ...question.question,
      questions: question.question.questions.slice(0, 1),
    },
  };
  cardNow = first;
  const cx = fakeCx();
  const c = new Cards();
  await c.poll(cx, "t1", true);
  let el = c.view("t1", T);
  assert.match(textOf(el), /Show all 2 questions.*1 more question follows/);
  assert.equal(byId(el, "card-answer"), null);
  fake.exec = ((prev) => (cmd, args) => {
    if (!args.includes("--all")) return prev(cmd, args);
    acts.push(args);
    return jl(header("card"), question, end);
  })(fake.exec);
  byId(el, "card-all")._h.on_click({}, cx);
  await cx.settle();
  assert.ok(acts.some((a) => a.includes("--all")));
  await c.poll(cx, "t1", true, true); // the screen still shows one question; the full card stays
  el = c.view("t1", T);
  assert.match(textOf(el), /question 1 of 2/);
  assert.ok(byId(el, "card-next"));
});

test("keys: 1-9 pick in the first open question, Enter sends; approval 1 allows, 2 denies", async () => {
  cardNow = question;
  const cx = fakeCx();
  const c = new Cards();
  await c.poll(cx, "t1", true);
  const key = (k, mods = {}) => c.key_down({ key: k, modifiers: mods }, cx, "t1");
  assert.equal(key("enter"), false, "nothing picked yet");
  assert.equal(key("2"), true, "picks Blue and goes on to question 2");
  assert.equal(key("1", { platform: true }), false, "cmd-1 is the tab key");
  assert.equal(key("7"), false, "no 7th option");
  key("1");
  key("3");
  assert.equal(key("enter"), true);
  await cx.settle();
  const i = acts[0].indexOf("--answers");
  assert.deepEqual(JSON.parse(acts[0][i + 1]), [{ picks: [1] }, { picks: [0, 2] }]);
  cardNow = approval;
  await c.poll(cx, "t1", true, true);
  assert.equal(key("2"), true);
  await cx.settle();
  assert.ok(acts.at(-1).includes("--deny"));
});

test("not wanted: the card is dropped and card is not read", async () => {
  const cx = fakeCx();
  const c = new Cards();
  await c.poll(cx, "t1", true);
  const before = log.exec.length;
  await c.poll(cx, "t1", false);
  assert.equal(c.card("t1"), null);
  assert.equal(log.exec.length, before);
});

test("no view makes input state while it draws (herdr-app refuses it)", async () => {
  const { made } = await import("../../fixtures/bakery.ts");
  const { ChatView } = await import("../../../mods/bakers/chat/view/chat.js");
  const { props } = await import("herdr");
  cardNow = { ...question };
  fake.exec = (_c, args) =>
    args[0] === "card"
      ? jl(header("card"), cardNow, end)
      : args[0] === "feed"
        ? jl(
            header("feed"),
            {
              type: "log",
              agent: "claude",
              path: "/l",
              start: 0,
              size: 1,
              cursor: "c",
            },
            { type: "splice", at: 0, count: 1 },
            { type: "row", id: "u1", k: "user", text: "hi" },
            end,
          )
        : jl(header(args[0]), end);
  fake.agents = [agent("t1", "blocked"), agent("t2", "blocked")];
  const cx = fakeCx();
  const chat = new ChatView();
  chat.init(props(), cx);
  await chat.tick(cx);
  await cx.settle();
  const before = made.textarea;
  chat.render(cx);
  fake.shared["bakery.agent"] = "t2";
  await chat.tick(cx);
  await cx.settle();
  chat.render(cx);
  assert.equal(made.textarea, before);
});

test("a question with unread ones never reads the others without a click", async () => {
  cardNow = {
    ...question,
    unread: 1,
    question: {
      ...question.question,
      questions: question.question.questions.slice(0, 1),
    },
  };
  let alls = 0;
  fake.exec = ((prev) => (cmd, args) => {
    if (!args.includes("--all")) return prev(cmd, args);
    alls++;
    return jl(header("card"), question, end);
  })(fake.exec);
  const cx = fakeCx();
  const c = new Cards();
  await c.poll(cx, "t1", true);
  await cx.settle();
  await c.poll(cx, "t1", true, true);
  await cx.settle();
  assert.equal(alls, 0, "no keys on a timer");
  assert.ok(byId(c.view("t1", T), "card-all"));
});

test("the card has no outer border; Next and Send sit at the right end, after the hint", async () => {
  cardNow = question;
  const cx = fakeCx();
  const c = new Cards();
  await c.poll(cx, "t1", true);
  const el = c.view("t1", T);
  assert.equal(el._a.border, undefined);
  const row = (function find(n) {
    return n?.kids?.some?.((k) => k._a?.id === "card-next")
      ? n
      : (n?.kids ?? []).map(find).find(Boolean);
  })(el);
  const ids = row.kids.map((k) => k._a?.id ?? (textOf(k).includes("picks") ? "hint" : "gap"));
  assert.equal(ids.at(-1), "card-next");
  assert.ok(ids.indexOf("hint") < ids.indexOf("card-next"));
});

test("two views of one card: Show all in one, both show every question", async () => {
  cardNow = {
    ...question,
    unread: 1,
    question: {
      ...question.question,
      questions: question.question.questions.slice(0, 1),
    },
  };
  let alls = 0;
  fake.exec = ((prev) => (cmd, args) => {
    if (!args.includes("--all")) return prev(cmd, args);
    alls++;
    return jl(header("card"), question, end);
  })(fake.exec);
  const cx = fakeCx();
  const a = new Cards(),
    b = new Cards();
  await a.poll(cx, "t1", true);
  await b.poll(cx, "t1", true);
  byId(a.view("t1", T), "card-all")._h.on_click({}, cx);
  await cx.settle();
  await b.poll(cx, "t1", true, true);
  await cx.settle();
  assert.equal(alls, 1);
  assert.match(textOf(b.view("t1", T)), /question 1 of 2/);
});

test("own answer: a row like the options; a press in it stays in the text box", async () => {
  cardNow = question;
  const cx = fakeCx();
  const c = new Cards(cx);
  await c.poll(cx, "t1", true);
  const row = byId(c.view("t1", T), "card-q0-other");
  assert.match(textOf(row), /3/, "numbered after the options");
  let stopped = 0;
  const ecx = {
    ...cx,
    stop_propagation() {
      stopped++;
    },
  };
  row._h.on_mouse_down?.({}, ecx);
  assert.equal(stopped, 1, "the card does not take the focus");
  assert.equal(c.byAgent.get("t1").picks.size, 0);
});

test("the number after the options moves the keyboard into the own-answer box", async () => {
  cardNow = question;
  const cx = fakeCx();
  const c = new Cards(cx);
  await c.poll(cx, "t1", true);
  let focused = 0;
  c.others[0].focus = () => {
    focused++;
  };
  assert.equal(c.key_down({ key: "3", modifiers: {} }, cx, "t1"), true);
  assert.equal(focused, 1);
});

test("another agent in the pane: the card says so, nothing sent", async () => {
  cardNow = approval;
  fake.result = "changed";
  fake.message = "another agent is in this pane now; nothing was sent";
  const cx = fakeCx();
  const c = new Cards();
  await c.poll(cx, "t1", true);
  byId(c.view("t1", T), "card-allow")._h.on_click({}, cx);
  await cx.settle();
  assert.match(textOf(byId(c.view("t1", T), "card-note")), /Another agent is in this pane now/);
});

test("another agent after some keys went in: the card keeps the message, not 'Nothing was sent'", async () => {
  cardNow = approval;
  fake.result = "changed";
  fake.message =
    "Another agent is in this pane now. Some keys may already be in: check the terminal.";
  const cx = fakeCx();
  const c = new Cards();
  await c.poll(cx, "t1", true);
  byId(c.view("t1", T), "card-allow")._h.on_click({}, cx);
  await cx.settle();
  const note = textOf(byId(c.view("t1", T), "card-note"));
  assert.match(note, /Some keys may already be in: check the terminal/);
  assert.doesNotMatch(note, /Nothing was sent/);
});

test("an approval already answered and still on screen: buttons off, 1 and 2 do nothing, it says so", async () => {
  const cx = fakeCx();
  const c = new Cards();
  // The key went out but the agent has not redrawn yet: the card comes back marked answered.
  fake.result = "unconfirmed";
  fake.message = "no answer in time; the key may still arrive";
  await c.poll(cx, "t1", true);
  const exec0 = fake.exec;
  fake.exec = (cmd, args) => {
    const r = exec0(cmd, args);
    if (args[0] === "approve") cardNow = { ...approval, answered: true };
    return r;
  };
  byId(c.view("t1", T), "card-allow")._h.on_click({}, cx);
  await cx.settle();
  assert.equal(acts.length, 1);
  const el = c.view("t1", T);
  assert.match(textOf(el), /may still arrive/);
  assert.equal(byId(el, "card-allow")._h.on_click, undefined, "Allow is off");
  assert.equal(byId(el, "card-deny")._h.on_click, undefined, "Deny is off");
  assert.match(textOf(el), /Answer sent/);
  assert.equal(c.key_down({ key: "1", keystroke: { key: "1" } }, cx, "t1"), false);
  await cx.settle();
  assert.equal(acts.length, 1, "no second approve");
  fake.message = undefined;
  fake.result = undefined;
});

test("an agent Flockbook cannot tell apart: the card shows the sidecar's reason, not 'another agent'", async () => {
  const cx = fakeCx();
  const c = new Cards();
  await c.poll(cx, "t1", true);
  fake.result = "no-identity";
  fake.message =
    "Flockbook cannot tell this agent from another program in this terminal, so it sends nothing. Use the terminal.";
  byId(c.view("t1", T), "card-allow")._h.on_click({}, cx);
  await cx.settle();
  const note = textOf(byId(c.view("t1", T), "card-note"));
  assert.match(note, /cannot tell this agent/);
  assert.doesNotMatch(note, /Another agent/);
  fake.result = undefined;
  fake.message = undefined;
});

test("another press was being handled at the same moment: it says press again, and the buttons stay on", async () => {
  cardNow = approval;
  const cx = fakeCx();
  const c = new Cards();
  await c.poll(cx, "t1", true);
  const n = acts.length;
  fake.result = "busy";
  fake.message =
    "Another press was being handled at the same moment, so this one sent nothing. Press again.";
  byId(c.view("t1", T), "card-allow")._h.on_click({}, cx);
  await cx.settle();
  const el = c.view("t1", T);
  assert.match(textOf(byId(el, "card-note")), /Press again/);
  assert.doesNotMatch(textOf(el), /Answer sent/, "not shown as answered");
  fake.result = undefined;
  fake.message = undefined;
  assert.notEqual(byId(el, "card-allow")._h.on_click, undefined, "Allow is still on");
  byId(el, "card-allow")._h.on_click({}, cx);
  await cx.settle();
  assert.equal(acts.length, n + 2, "the second press goes to the sidecar");
});

// Issue #11, item 4: the sidecar's `blocked` (the rule `answer` refuses with) shows from the start: Send off, the
// reason, and a button that opens the terminal.
const LABELS =
  "The terminal's review screen could not show which options were picked (an option with a comma or a ● or → mark, or two options alike). Answer in the terminal.";
const OWN =
  "Your own answer has a comma, a ● or → mark, or is the same as an option, so the terminal's review screen could not show it. Change it, or answer in the terminal.";

test("a question the review cannot show: Send off from the start, the reason, and Answer in terminal", async () => {
  cardNow = { ...question, blocked: LABELS };
  const cx = fakeCx();
  const c = new Cards(cx);
  await c.poll(cx, "t1", true);
  let el = c.view("t1", T);
  assert.match(
    textOf(byId(el, "card-blocked")),
    /review screen could not show/,
    "said on the first question already",
  );
  byId(el, "card-q0-o1")._h.on_click({}, cx);
  byId(c.view("t1", T), "card-q1-o0")._h.on_click({}, cx);
  el = c.view("t1", T);
  assert.equal(byId(el, "card-answer")._h.on_click, undefined, "Send is off");
  assert.equal(c.key_down({ key: "enter", modifiers: {} }, cx, "t1"), false, "Enter sends nothing");
  await cx.settle();
  assert.equal(acts.length, 0, "nothing went to the sidecar");
  byId(el, "card-terminal")._h.on_click({}, cx);
  await cx.settle();
  assert.equal(log.overlays.length, 1, "the terminal opens");
  assert.match(JSON.stringify(log.overlays[0]), /"terminal":"t1"/);
});

test("an own answer the review cannot show: checked again as it changes, Send off until it is fine", async () => {
  cardNow = question;
  const cards = [];
  fake.exec = (_c, args) => {
    if (args[0] !== "card") return jl(header(args[0]), end);
    cards.push(args);
    const i = args.indexOf("--answers");
    const a = i < 0 ? [] : JSON.parse(args[i + 1]);
    return jl(
      header("card"),
      a.some((x) => (x.other ?? "").includes(",")) ? { ...question, blocked: OWN } : question,
      end,
    );
  };
  const cx = fakeCx();
  const c = new Cards(cx);
  await c.poll(cx, "t1", true);
  assert.ok(!cards[0].includes("--answers"), "nothing typed yet: the labels only");
  byId(c.view("t1", T), "card-q0-o1")._h.on_click({}, cx);
  c.view("t1", T);
  const type = async (text) => {
    c.others[1].set_value(text);
    c.others[1]._h.change({}, cx);
    await c.poll(cx, "t1", true);
  };
  await type("x, y");
  const last = () => JSON.parse(cards.at(-1)[cards.at(-1).indexOf("--answers") + 1]);
  assert.deepEqual(
    last(),
    [{ picks: [1] }, { picks: [], other: "x, y" }],
    "a change reads the card again at once, with the answers so far",
  );
  let el = c.view("t1", T);
  assert.match(textOf(byId(el, "card-blocked")), /Change it, or answer in the terminal/);
  assert.equal(byId(el, "card-answer")._h.on_click, undefined, "Send is off");
  await type("olive");
  el = c.view("t1", T);
  assert.equal(byId(el, "card-blocked"), null, "fine now");
  assert.notEqual(byId(el, "card-answer")._h.on_click, undefined, "Send is on");
  assert.equal(c.others[1].value(), "olive", "the typed text stays");
});

test("draftFor includes picks; pick() resets throttle e.at so poll updates blocked right away", async () => {
  const q = question.question;
  assert.equal(draftFor(q, new Map(), new Map()), null, "empty picks and others -> null");
  assert.deepEqual(
    draftFor(q, new Map([[0, new Set([1])]]), new Map()),
    [{ picks: [1] }, { picks: [] }],
    "draftFor includes picks and { picks: [] } for unanswered questions",
  );

  cardNow = { ...question, blocked: LABELS };
  const calls = [];
  fake.exec = (_c, args) => {
    if (args[0] !== "card") return jl(header(args[0]), end);
    calls.push(args);
    const i = args.indexOf("--answers");
    const a = i < 0 ? [] : JSON.parse(args[i + 1]);
    return jl(
      header("card"),
      a[0]?.picks?.includes(0) ? question : { ...question, blocked: LABELS },
      end,
    );
  };
  const cx = fakeCx();
  const c = new Cards(cx);
  await c.poll(cx, "t1", true);
  assert.ok(!calls[0].includes("--answers"));
  byId(c.view("t1", T), "card-q0-o0")._h.on_click({}, cx);
  assert.equal(c.entry("t1").at, 0, "pick() resets e.at = 0 on a question card");
  await c.poll(cx, "t1", true); // non-forced poll runs immediately because e.at === 0
  assert.equal(calls.length, 2, "next poll reads card again with the new pick");
  const sentDraft = JSON.parse(calls[1][calls[1].indexOf("--answers") + 1]);
  assert.deepEqual(sentDraft, [{ picks: [0] }, { picks: [] }]);
  assert.equal(byId(c.view("t1", T), "card-blocked"), null, "picking option 0 clears blocked");
});

test("review-screen stop: when act fails and poll drops card to null, a read-only stop banner stays", async () => {
  cardNow = question;
  fake.exec = (_c, args) => {
    if (args[0] === "card") return jl(header("card"), cardNow ?? { type: "card" }, end);
    if (args[0] === "answer") {
      acts.push(args);
      cardNow = null; // Claude moved to Review screen where card is null
      return jl(
        header("answer"),
        {
          type: "done",
          result: "changed",
          message: "Review screen did not match; finish in the terminal.",
        },
        end,
      );
    }
    return jl(header(args[0]), end);
  };
  const cx = fakeCx();
  const c = new Cards(cx);
  await c.poll(cx, "t1", true);
  byId(c.view("t1", T), "card-q0-o0")._h.on_click({}, cx);
  byId(c.view("t1", T), "card-q1-o0")._h.on_click({}, cx);
  byId(c.view("t1", T), "card-answer")._h.on_click({}, cx);
  await cx.settle();

  const el = c.view("t1", T);
  assert.notEqual(
    el,
    null,
    "stop banner remains visible when card became null with an error/stop note",
  );
  assert.match(textOf(byId(el, "card-note")), /Review screen did not match/);
  assert.equal(byId(el, "card-q0-o0"), null, "option picking is hidden on stop banner");
  assert.equal(byId(el, "card-answer"), null, "Send answer is hidden on stop banner");
  assert.equal(c.key_down({ key: "1", modifiers: {} }, cx, "t1"), false, "digit keys disabled");
  assert.equal(c.key_down({ key: "enter", modifiers: {} }, cx, "t1"), false, "Enter disabled");

  // Subsequent poll while still wanted retains the stop banner; opening terminal works
  await c.poll(cx, "t1", true, true);
  assert.notEqual(byId(c.view("t1", T), "card-note"), null);
  byId(c.view("t1", T), "card-terminal")._h.on_click({}, cx);
  await cx.settle();
  assert.equal(log.overlays.length, 1);

  // Once agent is no longer wanted, banner clears
  await c.poll(cx, "t1", false);
  assert.equal(c.view("t1", T), null);
});

test("Show all screen- card re-checks blocked on kept full question set without --all keys", async () => {
  const yesNoQ = {
    toolUseId: "screen-yesno",
    agent: "claude",
    delivery: "picker",
    state: "pending",
    questions: [
      {
        id: "Q1?",
        header: "One",
        text: "Q1?",
        multi: false,
        options: [
          { label: "Yes", detail: "", recommended: false },
          { label: "Yes", detail: "", recommended: false },
          { label: "No", detail: "", recommended: false },
        ],
      },
      {
        id: "Q2?",
        header: "Two",
        text: "Q2?",
        multi: false,
        options: [
          { label: "A", detail: "", recommended: false },
          { label: "B", detail: "", recommended: false },
        ],
      },
    ],
  };
  const firstScreen = {
    type: "card",
    kind: "question",
    request: "screen-yesno",
    unread: 1,
    question: { ...yesNoQ, questions: yesNoQ.questions.slice(0, 1) },
  };
  const fullScreen = {
    type: "card",
    kind: "question",
    request: "screen-yesno",
    unread: 0,
    question: yesNoQ,
    blocked: LABELS,
  };
  let alls = 0;
  const pollArgs = [];
  fake.exec = (_c, args) => {
    if (args[0] !== "card") return jl(header(args[0]), end);
    if (args.includes("--all")) {
      alls += 1;
      return jl(header("card"), fullScreen, end);
    }
    pollArgs.push(args);
    const qi = args.indexOf("--question");
    if (qi >= 0) {
      const passedQ = JSON.parse(args[qi + 1]);
      const ai = args.indexOf("--answers");
      const a = ai >= 0 ? JSON.parse(args[ai + 1]) : [];
      const blocked = a[0]?.picks?.includes(2) ? undefined : LABELS;
      const { blocked: _drop, ...baseFull } = fullScreen;
      return jl(
        header("card"),
        { ...baseFull, question: passedQ, ...(blocked ? { blocked } : {}) },
        end,
      );
    }
    return jl(header("card"), firstScreen, end);
  };

  const cx = fakeCx();
  const c = new Cards(cx);
  await c.poll(cx, "t1", true);
  byId(c.view("t1", T), "card-all")._h.on_click({}, cx);
  await cx.settle();
  assert.equal(alls, 1);
  assert.notEqual(
    byId(c.view("t1", T), "card-blocked"),
    null,
    "initial colliding labels block Send",
  );

  // Pick unique "No" (option 2) on Q1 and "A" (option 0) on Q2; non-forced poll updates blocked without --all.
  byId(c.view("t1", T), "card-q0-o2")._h.on_click({}, cx);
  byId(c.view("t1", T), "card-q1-o0")._h.on_click({}, cx);
  await c.poll(cx, "t1", true);
  assert.equal(alls, 1, "no extra --all key presses on poll");
  let el = c.view("t1", T);
  assert.equal(
    byId(el, "card-blocked"),
    null,
    "picking unique 'No' clears blocked on Show all card",
  );
  assert.notEqual(
    byId(el, "card-answer")._h.on_click,
    undefined,
    "Send answer enables once blocked clears",
  );

  // Go back to Q1 and switch to colliding "Yes" (option 0): re-blocks without --all.
  byId(el, "card-back")._h.on_click({}, cx);
  byId(c.view("t1", T), "card-q0-o0")._h.on_click({}, cx);
  await c.poll(cx, "t1", true);
  assert.equal(alls, 1, "still no --all key presses");
  el = c.view("t1", T);
  assert.notEqual(byId(el, "card-blocked"), null, "picking colliding 'Yes' restores blocked");
  assert.equal(byId(el, "card-answer")._h.on_click, undefined, "Send answer disables again");
});

test("single-choice: picking an option then typing own answer sends picks: [] and other without Picks collision", async () => {
  const twoSingle = {
    toolUseId: "screen-single-other",
    agent: "claude",
    delivery: "picker",
    state: "pending",
    questions: [
      {
        id: "Q1?",
        header: "One",
        multi: false,
        options: [
          { label: "Alpha", detail: "", recommended: false },
          { label: "Beta", detail: "", recommended: false },
        ],
      },
      {
        id: "Q2?",
        header: "Two",
        multi: true,
        options: [
          { label: "X", detail: "", recommended: false },
          { label: "Y", detail: "", recommended: false },
        ],
      },
    ],
  };
  const picksMap = new Map([
    [0, new Set([0])],
    [1, new Set([1])],
  ]);
  const othersMap = new Map([
    [0, "olive"],
    [1, "custom"],
  ]);
  assert.deepEqual(
    draftFor(twoSingle, picksMap, othersMap),
    [
      { picks: [], other: "olive" },
      { picks: [1], other: "custom" },
    ],
    "draftFor drops picked option on single-choice when other is non-empty, keeps multi-choice picks",
  );
  assert.deepEqual(
    answersFor(twoSingle, picksMap, othersMap),
    [
      { picks: [], other: "olive" },
      { picks: [1], other: "custom" },
    ],
    "answersFor drops picked option on single-choice when other is non-empty, keeps multi-choice picks",
  );

  // Flow test against a sidecar enforcing validate_answer_caps (!multi && picks + other > 1 => Picks collision).
  const singleCard = {
    type: "card",
    kind: "question",
    request: "screen-single-other",
    unread: 0,
    question: twoSingle,
  };
  const drafts = [];
  const PICKS =
    "This selection looks the same as another choice on the review screen. Change a selection, or answer in the terminal.";
  fake.exec = (_c, args) => {
    if (args[0] === "answer") {
      acts.push(args);
      return jl(header("answer"), { type: "done", result: "sent" }, end);
    }
    if (args[0] !== "card") return jl(header(args[0]), end);
    const ai = args.indexOf("--answers");
    const a = ai >= 0 ? JSON.parse(args[ai + 1]) : [];
    drafts.push(a);
    const invalidSingle = twoSingle.questions.some(
      (q, i) => !q.multi && (a[i]?.picks?.length ?? 0) + (a[i]?.other?.trim() ? 1 : 0) > 1,
    );
    return jl(header("card"), invalidSingle ? { ...singleCard, blocked: PICKS } : singleCard, end);
  };

  const cx = fakeCx();
  const c = new Cards(cx);
  await c.poll(cx, "t1", true);
  // Pick option 0 on Q1, go back, type own answer "olive", then pick X on Q2 and send.
  byId(c.view("t1", T), "card-q0-o0")._h.on_click({}, cx);
  byId(c.view("t1", T), "card-back")._h.on_click({}, cx);
  c.view("t1", T);
  c.others[0].set_value("olive");
  c.others[0]._h.change({}, cx);
  await c.poll(cx, "t1", true);
  assert.deepEqual(drafts.at(-1), [{ picks: [], other: "olive" }, { picks: [] }]);
  assert.equal(
    byId(c.view("t1", T), "card-blocked"),
    null,
    "typing other on single-choice clears false Picks collision",
  );

  byId(c.view("t1", T), "card-next")._h.on_click({}, cx);
  byId(c.view("t1", T), "card-q1-o0")._h.on_click({}, cx);
  const el = c.view("t1", T);
  assert.notEqual(byId(el, "card-answer")._h.on_click, undefined, "Send answer is enabled");
  byId(el, "card-answer")._h.on_click({}, cx);
  await cx.settle();
  assert.deepEqual(JSON.parse(acts.at(-1)[acts.at(-1).indexOf("--answers") + 1]), [
    { picks: [], other: "olive" },
    { picks: [0] },
  ]);
});

test("single-choice UI: option renders unselected while own answer is non-empty, restores when cleared; multi keeps both", async () => {
  cardNow = {
    ...question,
    question: { ...question.question, agent: "claude" },
  };
  const cx = fakeCx();
  const c = new Cards(cx);
  await c.poll(cx, "t1", true);

  // Pick Q0 option 0 (single-choice), go back to Q0, confirm selected.
  byId(c.view("t1", T), "card-q0-o0")._h.on_click({}, cx);
  byId(c.view("t1", T), "card-back")._h.on_click({}, cx);
  let el = c.view("t1", T);
  assert.equal(byId(el, "card-q0-o0")._a.bg, "#selected");

  // Type own answer -> option row must not render selected, Other row renders selected, e.picks keeps 0.
  c.others[0].set_value("olive");
  c.others[0]._h.change({}, cx);
  el = c.view("t1", T);
  assert.equal(
    byId(el, "card-q0-o0")._a.bg,
    "#background",
    "old single-choice pick renders unselected while other is active",
  );
  assert.equal(byId(el, "card-q0-o0")._a.border_color, "#border");
  assert.equal(byId(el, "card-q0-other")._a.bg, "#selected");
  assert.ok(c.byAgent.get("t1").picks.get(0)?.has(0), "e.picks keeps the picked index");

  // Clearing own answer restores the option row's selection from e.picks.
  c.others[0].set_value("");
  c.others[0]._h.change({}, cx);
  el = c.view("t1", T);
  assert.equal(
    byId(el, "card-q0-o0")._a.bg,
    "#selected",
    "clearing other restores single-choice pick highlight",
  );
  assert.equal(byId(el, "card-q0-other")._a.bg, "#background");

  // Multi-choice Q1 still allows option + own answer simultaneously.
  byId(el, "card-next")._h.on_click({}, cx);
  byId(c.view("t1", T), "card-q1-o0")._h.on_click({}, cx);
  c.view("t1", T);
  c.others[1].set_value("extra");
  c.others[1]._h.change({}, cx);
  el = c.view("t1", T);
  assert.equal(
    byId(el, "card-q1-o0")._a.bg,
    "#selected",
    "multi-choice keeps option highlighted with other",
  );
  assert.equal(byId(el, "card-q1-other")._a.bg, "#selected");
});

test("codex single-choice keeps picked option with notes in answers and UI", async () => {
  const codexQ = { ...question.question, agent: "codex" };
  const picksMap = new Map([
    [0, new Set([1])],
    [1, new Set([0])],
  ]);
  const othersMap = new Map([[0, "use notes"]]);
  assert.deepEqual(
    draftFor(codexQ, picksMap, othersMap),
    [{ picks: [1], other: "use notes" }, { picks: [0] }],
    "codex draftFor keeps single-choice pick alongside notes",
  );
  assert.deepEqual(
    answersFor(codexQ, picksMap, othersMap),
    [{ picks: [1], other: "use notes" }, { picks: [0] }],
    "codex answersFor keeps single-choice pick alongside notes",
  );

  cardNow = { ...question, question: codexQ };
  const cx = fakeCx();
  const c = new Cards(cx);
  await c.poll(cx, "t1", true);
  byId(c.view("t1", T), "card-q0-o1")._h.on_click({}, cx);
  byId(c.view("t1", T), "card-back")._h.on_click({}, cx);
  c.view("t1", T);
  c.others[0].set_value("use notes");
  c.others[0]._h.change({}, cx);
  const el = c.view("t1", T);
  assert.equal(
    byId(el, "card-q0-o1")._a.bg,
    "#selected",
    "codex keeps picked single-choice row highlighted with notes",
  );
  assert.equal(byId(el, "card-q0-other")._a.bg, "#selected");
});

test("the own-answer row lets keys through, and the card reads 1-9 only while it holds the keyboard", async () => {
  cardNow = question;
  const cx = fakeCx();
  let held = false;
  cx.focus_handle = () => ({
    is_focused: () => held,
    focus() {},
    release() {},
  });
  const c = new Cards(cx);
  await c.poll(cx, "t1", true);
  const box = byId(c.view("t1", T), "card");
  const row = byId(box, "card-q0-other");
  assert.ok(row._h.on_mouse_down, "a press in the row stays in the text box");
  assert.equal(row._h.on_key_down, undefined, "typed keys reach the Textarea");
  let stopped = 0;
  const ecx = {
    ...cx,
    stop_propagation() {
      stopped++;
    },
  };
  box._h.on_key_down({ key: "1", modifiers: {} }, ecx);
  assert.equal(c.byAgent.get("t1").picks.size, 0, "no pick while another view holds the keyboard");
  assert.equal(stopped, 0);
  held = true;
  box._h.on_key_down({ key: "1", modifiers: {} }, ecx);
  assert.equal(c.byAgent.get("t1").picks.get(0)?.has(0), true);
  assert.equal(stopped, 1);
});

const oneQuestion = {
  ...question,
  question: {
    ...question.question,
    questions: [question.question.questions[0]],
  },
};

test("answerWith: no card is false; one waiting question takes the text as its own answer; two send the note", async () => {
  const cx = fakeCx();
  const c = new Cards(cx);
  assert.equal(c.answerWith(cx, "t1", "hi"), false, "no card");
  cardNow = oneQuestion;
  await c.poll(cx, "t1", true);
  assert.equal(c.answerWith(cx, "t1", "Purple"), true);
  await cx.settle();
  assert.equal(acts.length, 1);
  assert.deepEqual(JSON.parse(acts[0][acts[0].indexOf("--answers") + 1]), [
    { picks: [], other: "Purple" },
  ]);
  assert.equal(c.card("t1"), null, "the card went");
  cardNow = question;
  await c.poll(cx, "t1", true, true);
  assert.equal(
    c.answerWith(cx, "t1", "Purple"),
    "The agent waits for its questions in the card above: answer them there.",
  );
  assert.equal(acts.length, 1, "nothing sent");
});

test("typeable: what herdr-core can type key by key", () => {
  assert.equal(typeable("Gruen ok"), true);
  assert.equal(typeable("a,b.c;d/e-f=g[h]i\\j`k'l"), true);
  for (const s of ["Grün", "warum?", "x!"]) assert.equal(typeable(s), false, s);
});

const typeSomething = (text) => `${text}\n\n ❯ 1. Red\n   2. Blue\n   3. Type something.\n`;
// hc as the screen helpers call it: `read` serves the screen, anything else succeeds.
const hcScreen = (screen, calls) => (_c, args) => {
  calls.push(args);
  if (args[0] === "read") return { code: 0, stdout: JSON.stringify({ text: screen }), stderr: "" };
  return { code: 0, stdout: "{}", stderr: "" };
};

test("pasteAnswer: the number of Type something., then the text pasted; not when the question left the screen", async () => {
  const calls = [];
  fake.exec = hcScreen(typeSomething("Pick a color?"), calls);
  const r = await pasteAnswer("t1", oneQuestion.question, "Grün, warum?", async () => {});
  assert.deepEqual(r.lines[0], { type: "done", result: "sent" });
  assert.deepEqual(calls.slice(1), [
    ["keys", "t1", "3"],
    ["send", "--json", "--force", "t1", "Grün, warum?"],
  ]);
  calls.length = 0;
  fake.exec = hcScreen(typeSomething("Something else entirely"), calls);
  const gone = await pasteAnswer("t1", oneQuestion.question, "Grün", async () => {});
  assert.equal(gone.lines[0].result, "changed");
  assert.deepEqual(calls, [["read", "t1", "--json"]], "no keys sent");
});

test("answer: an own answer herdr-core cannot type is pasted; a typeable one goes through the sidecar", async () => {
  const claudeOne = {
    ...oneQuestion,
    question: { ...oneQuestion.question, agent: "claude" },
  };
  const cx = fakeCx();
  cx.timer.after = (_ms, f) => {
    f();
    return 0;
  };
  const c = new Cards(cx);
  const calls = [];
  const sidecarExec = fake.exec;
  fake.exec = (cmd, args, o) =>
    cmd === "hc"
      ? hcScreen(typeSomething("Pick a color?"), calls)(cmd, args)
      : sidecarExec(cmd, args, o);
  cardNow = claudeOne;
  await c.poll(cx, "t1", true);
  c.entry("t1").others.set(0, "Grün, warum?");
  await c.answer(cx, "t1");
  assert.deepEqual(
    calls.map((a) => a[0]),
    ["read", "keys", "send"],
  );
  assert.equal(acts.length, 0, "not through the sidecar");
  cardNow = claudeOne;
  await c.poll(cx, "t1", true, true);
  c.entry("t1").others.set(0, "Gruen, warum");
  await c.answer(cx, "t1");
  assert.equal(acts.length, 1, "a typeable answer still goes through the sidecar");
});

// hc as above, but one command fails with a stderr text.
const hcFailing = (screen, calls, failing, stderr) => (_c, args) => {
  calls.push(args);
  if (args[0] === failing) return { code: 1, stdout: "", stderr };
  return hcScreen(screen, [])(_c, args);
};

test("pasteAnswer: a failing key press or paste gives the stderr text as an error, not a throw", async () => {
  const screen = typeSomething("Pick a color?");
  const calls = [];
  fake.exec = hcFailing(screen, calls, "keys", "  no such terminal\n");
  const k = await pasteAnswer("t1", oneQuestion.question, "Grün", async () => {});
  assert.deepEqual(k.lines, []);
  assert.equal(k.error.message, "no such terminal");
  assert.deepEqual(
    calls.map((a) => a[0]),
    ["read", "keys"],
    "nothing pasted after a failed key press",
  );
  fake.exec = hcFailing(screen, [], "send", "pane is gone");
  const s = await pasteAnswer("t1", oneQuestion.question, "Grün", async () => {});
  assert.deepEqual(s.lines, []);
  assert.equal(s.error.message, "pane is gone");
  fake.exec = hcFailing(screen, [], "send", "");
  const bare = await pasteAnswer("t1", oneQuestion.question, "Grün", async () => {});
  assert.equal(bare.error.message, "Could not paste the answer.");
});

test("answer: a failed paste shows its message as the card's note", async () => {
  const claudeOne = {
    ...oneQuestion,
    question: { ...oneQuestion.question, agent: "claude" },
  };
  const cx = fakeCx();
  cx.timer.after = (_ms, f) => {
    f();
    return 0;
  };
  const c = new Cards(cx);
  const sidecarExec = fake.exec;
  fake.exec = (cmd, args, o) =>
    cmd === "hc"
      ? hcFailing(typeSomething("Pick a color?"), [], "send", "pane is gone")(cmd, args)
      : sidecarExec(cmd, args, o);
  cardNow = claudeOne;
  await c.poll(cx, "t1", true);
  c.entry("t1").others.set(0, "Grün, warum?");
  await c.answer(cx, "t1");
  assert.match(textOf(byId(c.view("t1", T), "card-note")), /pane is gone/);
  assert.notEqual(c.card("t1"), null, "the card stays so the answer can be sent again");
});

test("pasteAnswer: the key press comes first, then the 300 ms wait, then the paste", async () => {
  const events = [];
  fake.exec = (_cmd, args) => {
    if (args[0] === "read")
      return {
        code: 0,
        stdout: JSON.stringify({ text: typeSomething("Pick a color?") }),
        stderr: "",
      };
    events.push(args[0]);
    return { code: 0, stdout: "{}", stderr: "" };
  };
  await pasteAnswer("t1", oneQuestion.question, "Grün", async (ms) => {
    events.push(`sleep ${ms}`);
  });
  assert.deepEqual(events, ["keys", "sleep 300", "send"]);
});

// Bug B1: behind the chat, a run's terminal keeps a stale size (47x35), and the helper refuses a wrapped key line.
// While a card waits, its poll shows the run's terminal for a moment so Herdr sizes it (the flip); the click on the
// card then goes out exactly as before. `hc get` gives `before` until the tab was selected, then `after` (null:
// fails; a test may change both later). `hold(n)` may delay the n-th read (a promise) or let it hang.
// `seen.atWrite`: the selects made when the helper's write went out.
const selects = () => log.run.filter(([n]) => n === "layout.select").map(([, a]) => a.child);
// When the chat was selected again, on the virtual clock.
const chatAt = () => log.run.find(([n, a]) => n === "layout.select" && a.child === "chat")?.[2];
let clock = 0;
// log.run with the clock at each call; `throwOn`: a select of that child throws (the layout is gone), `times` times.
const runLog = (throwOn, times = Infinity) => {
  const a = [];
  a.push = (x) => {
    if (x[1]?.child && x[1].child === throwOn && times-- > 0) throw new Error("the layout is gone");
    return Array.prototype.push.call(a, [...x, clock]);
  };
  return a;
};
function sized(before, after, hold = () => null) {
  const exec0 = fake.exec;
  const seen = { atWrite: null, reads: 0, before, after };
  fake.exec = (cmd, args) => {
    if (cmd === "hc" && args[0] === "get") {
      const reply = () => {
        const s = selects().includes("tab") ? seen.after : seen.before;
        return s
          ? { code: 0, stdout: JSON.stringify({ cols: s[0], rows: s[1] }), stderr: "" }
          : { code: 1, stdout: "", stderr: "no such terminal" };
      };
      const h = hold(++seen.reads);
      return h ? h.then(reply) : reply();
    }
    if (args[0] === "approve" || args[0] === "answer") seen.atWrite = selects();
    return exec0(cmd, args);
  };
  return seen;
}
// A cx whose timers fire in the order they are due, on a virtual clock (one per registration, each in its own turn).
let lastCx;
const timedCx = () => {
  const cx = fakeCx();
  lastCx = cx;
  const due = [];
  clock = 0;
  cx.timer.after = (ms, f) => {
    cx.timers.push({ ms, once: true });
    due.push({ at: clock + ms, f });
    due.sort((a, b) => a.at - b.at);
    setTimeout(() => {
      const t = due.shift();
      clock = t.at;
      t.f();
    }, 0);
    return 0;
  };
  return cx;
};
const turns = async (n = 100) => {
  for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0));
};
// Promise jobs only: no timer fires, so a flip waiting on a held read is still in flight.
const micro = async () => {
  for (let i = 0; i < 50; i++) await null;
};
// A promise the test settles: a read held until then.
const gate = () => {
  let open;
  const p = new Promise((r) => {
    open = r;
  });
  return Object.assign(p, { open: () => open(undefined) });
};
const HOME = "/home/test/.config/herdr-app",
  CACHE = `${HOME}/flockbook/cache.json`;
// Each test its own terminal: the size a flip confirmed is kept per address.
let serial = 0;
const fresh = () => `t1-${++serial}`;

for (const kind of ["approve", "answer"]) {
  const card = () => (kind === "approve" ? approval : question);
  const act = async (c, cx, address) => {
    if (kind === "approve") return c.approve(cx, address, true);
    c.entry(address).picks.set(0, new Set([0]));
    c.entry(address).picks.set(1, new Set([1]));
    return c.answer(cx, address);
  };
  // What the click sends: that card's request, and for a question its picks.
  const sends = (address) =>
    kind === "approve"
      ? ["approve", "--terminal", address, "--request", "toolu_1", "--allow"]
      : [
          "answer",
          "--terminal",
          address,
          "--request",
          "toolu_q",
          "--answers",
          JSON.stringify([{ picks: [0] }, { picks: [1] }]),
        ];
  // The card's terminal runs in the shown tab (tb-t1), as when its chat shows; the card's first poll.
  const start = async (address = fresh(), { settle = true, prep = (_cx, _c) => {} } = {}) => {
    if (!fake.spaces[0]?.tabs?.length)
      fake.spaces = [space("sp1", { tabs: [{ id: "tb-t1", active: true }] })];
    fake.agents = [...fake.agents, agent(address, "blocked", { tab: "tb-t1" })];
    cardNow = card();
    const cx = timedCx();
    const c = new Cards();
    prep(cx, c);
    await c.poll(cx, address, true);
    if (settle) await turns();
    return { cx, c, address };
  };
  // The next poll of the same card, with the terminal at `before` again until the tab shows.
  const again = async (c, cx, address, seen, before, after) => {
    log.run = runLog();
    [seen.before, seen.after] = [before, after];
    cardNow = card();
    await c.poll(cx, address, true, true);
    await turns();
  };
  const fresh0 = () => {
    acts = [];
    fake.result = undefined;
    log.run = runLog();
    fake.shared["bakery.screen"] = "chat";
  };

  test(`${kind}: a stale size on the card's first poll shows the tab, then the chat; the click then only sends`, async () => {
    fresh0();
    const seen = sized([47, 35], [120, 40]);
    const { cx, c, address } = await start(fresh(), { settle: false });
    const e = c.entry(address),
      was = e.card,
      picks = e.picks;
    await turns();
    assert.deepEqual(selects(), ["tab", "chat"]);
    assert.ok(chatAt() <= 1000);
    assert.equal(e.card, was, "the flip leaves the card");
    assert.equal(e.picks, picks, "and its picks");
    assert.equal(e.sending, false);
    assert.deepEqual(
      log.shared.filter(([k]) => k === "bakery.screen" || k === "bakery.tab.view"),
      [],
      "the stored screen and view stay",
    );
    await act(c, cx, address);
    assert.deepEqual(seen.atWrite, ["tab", "chat"], "no select at the click");
    assert.deepEqual(acts, [[...sends(address), "--cache", CACHE, "--home", HOME]]);
    assert.equal(c.card(address), null, "the answer went in");
    await turns();
    assert.deepEqual(selects(), ["tab", "chat"], "nothing after the click");
  });

  test(`${kind}: a size that is fine (or unknown) selects nothing`, async () => {
    for (const s of [[120, 40], null]) {
      fresh0();
      const seen = sized(s, [130, 50]);
      const { cx, c, address } = await start();
      assert.deepEqual(selects(), [], JSON.stringify(s));
      await act(c, cx, address);
      assert.deepEqual(seen.atWrite, []);
      assert.equal(acts.length, 1);
    }
  });

  test(`${kind}: not on the Terminal view, a ticket, a CLI run, or a terminal not in the active tab`, async () => {
    for (const [screen, address, tabs] of [
      ["tab", fresh(), null],
      ["ticket", fresh(), null],
      ["chat", "cli:box/7", null],
      [
        "chat",
        fresh(),
        [
          { id: "tb-t1", active: false },
          { id: "tb-t2", active: true },
        ],
      ],
    ]) {
      fresh0();
      fake.shared["bakery.screen"] = screen;
      if (tabs) fake.spaces = [space("sp1", { tabs })];
      const seen = sized([47, 35], [120, 40]);
      const { cx, c } = await start(address);
      assert.deepEqual(selects(), [], `${screen} ${address}`);
      assert.equal(seen.reads, 0, `${screen} ${address}: not even a size read`);
      await act(c, cx, address);
      assert.equal(acts.length, 1);
      fake.spaces = [];
    }
  });

  test(`${kind}: a size that never changes, or hc failing, shows the chat again within 1 s`, async () => {
    for (const after of [[47, 35], null]) {
      fresh0();
      sized([47, 35], after);
      await start();
      assert.deepEqual(selects(), ["tab", "chat"], JSON.stringify(after));
      assert.ok(chatAt() <= 1000, `the chat shows again within 1 s (${chatAt()} ms)`);
    }
  });

  test(`${kind}: a size read that is slow or never ends: the chat shows again within 1 s, a late reply selects nothing`, async () => {
    for (const [what, n] of [
      ["slow", 1],
      ["slow", 2],
      ["hanging", 1],
      ["hanging", 2],
    ]) {
      fresh0();
      sized([47, 35], [120, 40], (i) =>
        i !== n
          ? null
          : what === "hanging"
            ? new Promise(() => {})
            : new Promise((r) => lastCx.timer.after(2000, () => r(undefined))),
      );
      const s = await start();
      // The first read held: nothing selected. The second: the tab, then the chat again at the deadline.
      assert.deepEqual(selects(), n === 1 ? [] : ["tab", "chat"], `${what} read ${n}`);
      if (n === 2) assert.ok(chatAt() <= 1000, `${what} read ${n}: within 1 s (${chatAt()} ms)`);
      assert.ok(clock >= (what === "slow" ? 2000 : 1000), "the late reply came");
      await act(s.c, s.cx, s.address);
      assert.equal(acts.length, 1, `${what} read ${n}: the click sends`);
    }
  });

  test(`${kind}: a ticket, the Terminal view or another tab opened during the flip stays; its confirmed size is kept`, async () => {
    for (const to of ["ticket", "tab", "other tab"]) {
      fresh0();
      const t1 = { id: "tb-t1", active: true },
        t2 = { id: "tb-t2", active: false };
      fake.spaces = [space("sp1", { tabs: [t1, t2] })];
      // Read 2 (after the select) confirms 47x35; during read 3 the user goes elsewhere.
      const seen = sized([47, 35], [47, 35], (i) => {
        if (i !== 3) return null;
        if (to === "other tab") [t1.active, t2.active] = [false, true];
        else {
          // showScreen (a ticket; setTabView for the Terminal view) stores the screen and selects it.
          fake.shared["bakery.screen"] = to;
          log.run.push(["layout.select", { stack: "screen", child: to }]);
        }
        return null;
      });
      const { cx, c, address } = await start();
      assert.deepEqual(
        selects(),
        to === "other tab" ? ["tab"] : ["tab", to],
        `${to}: not the chat again`,
      );
      // Back on this chat: the size the flip confirmed is kept, so no second flash.
      [t1.active, t2.active] = [true, false];
      fake.shared["bakery.screen"] = "chat";
      await again(c, cx, address, seen, [47, 35], [47, 35]);
      assert.deepEqual(selects(), [], `${to}: the confirmed size is kept`);
    }
  });

  test(`${kind}: the terminal briefly missing from agents() during a read: the chat is still restored`, async () => {
    fresh0();
    sized([47, 35], [120, 40], (i) => {
      if (i === 2) fake.agents = fake.agents.filter((a) => a.tab !== "tb-t1");
      return null;
    });
    await start();
    assert.deepEqual(selects(), ["tab", "chat"]);
  });

  test(`${kind}: two polls on a small pane flash the terminal once`, async () => {
    fresh0();
    // The pane itself is 70x27: a flip gives the terminal that size, and the next poll finds it again.
    const seen = sized([47, 35], [70, 27]);
    const { cx, c, address } = await start();
    assert.deepEqual(selects(), ["tab", "chat"]);
    await again(c, cx, address, seen, [70, 27], [70, 27]);
    assert.deepEqual(selects(), [], "the second poll selects nothing");
  });

  test(`${kind}: the pane grows after a flip on a small pane: the next poll flips again`, async () => {
    fresh0();
    fake.shared["bakery.window.width"] = 700;
    fake.shared["bakery.window.height"] = 500;
    const seen = sized([47, 35], [70, 27]);
    const { cx, c, address } = await start();
    assert.deepEqual(selects(), ["tab", "chat"]);
    // The window grows while the chat shows: the hidden terminal keeps 70x27, the pane now gives it 120x40.
    fake.shared["bakery.window.width"] = 1400;
    fake.shared["bakery.window.height"] = 900;
    await again(c, cx, address, seen, [70, 27], [120, 40]);
    assert.deepEqual(selects(), ["tab", "chat"], "the grown pane flips again");
  });

  test(`${kind}: the pane grows while the read after the select is pending: nothing is kept`, async () => {
    fresh0();
    fake.shared["bakery.window.width"] = 700;
    fake.shared["bakery.window.height"] = 500;
    // Read 2 started in the 700x500 pane; it returns 70x27 only after the pane grew to 1400.
    const seen = sized([47, 35], [70, 27], (i) => {
      if (i !== 2) return null;
      fake.shared["bakery.window.width"] = 1400;
      return Promise.resolve();
    });
    const { cx, c, address } = await start();
    assert.deepEqual(selects(), ["tab", "chat"]);
    await again(c, cx, address, seen, [70, 27], [120, 40]);
    assert.deepEqual(selects(), ["tab", "chat"], "70x27 is not the 1400x500 pane's size");
  });

  test(`${kind}: a flip that saw no size after the select keeps none: the next poll flips again`, async () => {
    for (const [what, after, hold] of [
      ["the deadline (read 2 hangs)", [120, 40], (i) => (i === 2 ? new Promise(() => {}) : null)],
      ["hc failing after the select", null, () => null],
      [
        "read 2 later than the deadline",
        [120, 40],
        (i) => (i === 2 ? new Promise((r) => lastCx.timer.after(2000, () => r(undefined))) : null),
      ],
    ]) {
      fresh0();
      const seen = sized([47, 35], after, hold);
      const s = await start();
      assert.deepEqual(selects(), ["tab", "chat"], what);
      seen.reads = 10; // no more holds
      await again(s.c, s.cx, s.address, seen, [47, 35], [120, 40]);
      assert.deepEqual(selects(), ["tab", "chat"], `${what}: the next poll flips again`);
    }
    // A size a read after the select confirmed (the pane gives 47x35 itself) is kept: no second flash.
    fresh0();
    const seen = sized([47, 35], [47, 35]);
    const { cx, c, address } = await start();
    await again(c, cx, address, seen, [47, 35], [47, 35]);
    assert.deepEqual(selects(), [], "a confirmed size does not flash again");
  });

  test(`${kind}: a kept size the helper then refuses is dropped: the next poll flips again`, async () => {
    for (const refused of ["screen_changed", "changed"]) {
      fresh0();
      // 47x35 throughout: confirmed and kept.
      const seen = sized([47, 35], [47, 35]);
      const { cx, c, address } = await start();
      await again(c, cx, address, seen, [47, 35], [47, 35]);
      assert.deepEqual(selects(), [], `${refused}: the kept size skips the flip`);
      fake.result = refused;
      [seen.before, seen.after] = [
        [47, 35],
        [120, 40],
      ];
      await act(c, cx, address);
      assert.deepEqual(seen.atWrite, [], `${refused}: no select at the click`);
      assert.equal(acts.length, 1, `${refused}: the click sent`);
      // act's own read after the answer is the next poll.
      await turns();
      assert.deepEqual(selects(), ["tab", "chat"], `${refused}: the next poll flips again`);
      fake.result = undefined;
    }
  });

  test(`${kind}: a poll that clears or replaces the card during the flip: no throw, nothing sent, one flip`, async () => {
    for (const next of [null, { ...card(), request: "toolu_2" }]) {
      fresh0();
      const held = gate();
      sized([47, 35], [120, 40], (i) => (i === 2 ? held : null));
      const { cx, c, address } = await start(fresh(), { settle: false });
      await micro();
      assert.deepEqual(selects(), ["tab"], "the flip waits on read 2");
      cardNow = next;
      await c.poll(cx, address, true, true);
      await micro();
      assert.equal(c.card(address)?.request ?? null, next?.request ?? null);
      held.open();
      await turns();
      assert.deepEqual(selects(), ["tab", "chat"], "one flip, the chat again");
      assert.equal(acts.length, 0, "nothing sent");
    }
  });

  test(`${kind}: a click during the flip sends that card's request and picks, with no select in between`, async () => {
    fresh0();
    const held = gate();
    const seen = sized([47, 35], [120, 40], (i) => (i === 2 ? held : null));
    const { cx, c, address } = await start(fresh(), { settle: false });
    await micro();
    assert.deepEqual(selects(), ["tab"], "the flip waits on read 2");
    await act(c, cx, address);
    assert.deepEqual(seen.atWrite, ["tab"], "the click adds no select");
    assert.equal(acts.length, 1);
    assert.deepEqual(acts[0].slice(0, sends(address).length), sends(address));
    held.open();
    await turns();
    assert.deepEqual(selects(), ["tab", "chat"]);
  });

  test(`${kind}: a throw from a select or the timer is caught; polling and clicking go on`, async () => {
    for (const what of ["tab", "chat", "timer"]) {
      fresh0();
      const seen = sized([47, 35], [120, 40]);
      if (what !== "timer") log.run = runLog(what);
      const { cx, c, address } = await start(fresh(), {
        prep: (cx) => {
          if (what === "timer")
            cx.timer.after = () => {
              throw new Error("the mod was reloaded");
            };
        },
      });
      assert.ok(seen.reads > 0, `${what}: the flip ran`);
      // The select that threw is not in the log. A throwing timer rejects the deadline, which ends the flip;
      // under Bun read 1 and the select come first, so the end of the flip brings the chat back.
      assert.deepEqual(
        selects(),
        { tab: ["chat"], chat: ["tab"], timer: ["tab", "chat"] }[what],
        what,
      );
      cardNow = card();
      await c.poll(cx, address, true, true);
      await turns();
      assert.ok(c.card(address), `${what}: the card still shows`);
      await act(c, cx, address);
      assert.equal(acts.length, 1, `${what}: the click sent`);
      assert.equal(c.card(address), null, `${what}: the answer went in`);
    }
  });

  test(`${kind}: a refusal while a flip is in flight is not overwritten: the next poll flips again`, async () => {
    for (const refused of ["screen_changed", "changed"]) {
      fresh0();
      const held = gate();
      // 47x35 throughout: the flip confirms it, and would keep it.
      const seen = sized([47, 35], [47, 35], (i) => (i === 1 ? held : null));
      const { cx, c, address } = await start(fresh(), { settle: false });
      await micro();
      fake.result = refused;
      await act(c, cx, address);
      fake.result = undefined;
      assert.equal(acts.length, 1, `${refused}: the click sent`);
      held.open();
      await turns();
      assert.deepEqual(selects(), ["tab", "chat"], `${refused}: the flip ran on`);
      await again(c, cx, address, seen, [47, 35], [47, 35]);
      assert.deepEqual(selects(), ["tab", "chat"], `${refused}: the next poll flips again`);
    }
  });

  test(`${kind}: a restore that fails is retried on the next poll, while the view is still the flip's`, async () => {
    for (const away of [false, true]) {
      fresh0();
      const lines = [];
      const log0 = console.log;
      console.log = (l) => lines.push(l);
      try {
        log.run = runLog("chat", 1);
        sized([47, 35], [120, 40]);
        const { cx, c, address } = await start();
        assert.deepEqual(selects(), ["tab"], "the restore threw");
        assert.ok(
          lines.some((l) => String(l).startsWith(`[bakery-flip] restore ${address}`)),
          "a console line tells",
        );
        // 120x40 is kept now: the size alone would not flip again.
        if (away) fake.shared["bakery.screen"] = "ticket";
        cardNow = card();
        await c.poll(cx, address, true, true);
        await turns();
        assert.deepEqual(selects(), away ? ["tab"] : ["tab", "chat"], `away ${away}`);
        fake.shared["bakery.screen"] = "chat";
        await c.poll(cx, address, true, true);
        await turns();
        assert.deepEqual(selects(), away ? ["tab"] : ["tab", "chat"], `away ${away}: once`);
      } finally {
        console.log = log0;
      }
    }
  });

  test(`${kind}: the card answered while read 1 is pending: no flip`, async () => {
    fresh0();
    const held = gate();
    sized([47, 35], [120, 40], (i) => (i === 1 ? held : null));
    const { cx, c, address } = await start(fresh(), { settle: false });
    await micro();
    await act(c, cx, address);
    assert.equal(c.card(address), null, "the answer went in");
    held.open();
    await turns();
    assert.deepEqual(selects(), []);
  });

  test(`${kind}: a key typed in the chat in the last 2 s holds the flip for a later poll`, async () => {
    fresh0();
    let held = null;
    const seen = sized([47, 35], [120, 40], () => held);
    const { cx, c, address } = await start(fresh(), {
      prep: (_cx, c) => {
        c.keyAt = Date.now();
      },
    });
    assert.deepEqual(selects(), [], "a key just now");
    // A key during read 1: no select either.
    held = gate();
    c.keyAt = Date.now() - 2500;
    await c.poll(cx, address, true, true);
    await micro();
    c.keyAt = Date.now();
    held.open();
    held = null;
    await turns();
    assert.deepEqual(selects(), [], "a key during read 1");
    // After the pause, the next poll flips.
    c.keyAt = Date.now() - 2001;
    await again(c, cx, address, seen, [47, 35], [120, 40]);
    assert.deepEqual(selects(), ["tab", "chat"], "the poll after the pause");
  });
}
