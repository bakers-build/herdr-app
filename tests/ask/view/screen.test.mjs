// The Asks screen as a person uses it: the cards of agents waiting at a dialog and of tickets waiting on an answer.
// Copied from tests-bakery/bakers-ask-screen.test.mjs and the view cases of bakers-ask.test.mjs (plan map M5).
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import {
  fake,
  log,
  reset,
  byId,
  textOf,
  fakeCx,
  world as bakersWorld,
  unworld,
  res,
  refused,
  seedFeed,
  feedOf,
  useBakery,
} from "../../fixtures/bakery.ts";
import { tools } from "../../harness.ts";

const { default: Asks } = await import("../../../mods/bakers/ask/view/screen.js");
const { readState } = await import("../../../mods/bakers/ask/state.js");
await import("../../../mods/bakers/main.js");
const { viewOf } = await import("../../../mods/bakers/core/router.js");

useBakery();
const realNow = Date.now;
afterEach(() => {
  Date.now = realNow;
  unworld();
});
// Time that moves 500 ms with every look, so a wait loop ends without waiting.
const ticking = () => {
  let t = realNow();
  Date.now = () => (t += 500);
};
// A cx whose timers fire at once: a sleep in a delivery does not wait.
const instantCx = () => {
  const cx = fakeCx();
  cx.timer.after = (_ms, f) => {
    f(cx);
    return 0;
  };
  return cx;
};

const has = (el, tag) => el?.tag === tag || (el?.kids ?? []).some((k) => has(k, tag));
const click = (el, id, cx = fakeCx()) => {
  const b = byId(el, id);
  assert.ok(b, `no element ${id}`);
  b._h.on_click(null, cx);
  return cx;
};
const text = (v, cx = fakeCx()) => textOf(v.render(cx));

const TERM_MSG = "approve Bash: npm test";
const ask = (o = {}) => ({
  id: "a1",
  address: "t1",
  pane: "p1",
  agent: "Fix readme",
  program: null,
  ticket: "HERDRAPP-7",
  run: "12",
  turn: 3,
  msg: TERM_MSG,
  detected_at: realNow(),
  state: "pending",
  kind: "APPROVAL",
  question: "Allow Bash: npm test",
  options: [
    { n: 1, label: "Yes", detail: "" },
    { n: 2, label: "No", detail: "" },
  ],
  recommended: null,
  context: "",
  source: "report",
  enriched: true,
  answer: null,
  error: null,
  note: null,
  ...o,
});
const seed = (asks) => {
  fake.shared["bakers-ask.state"] = { schema: 1, asks, answered: [] };
};
const blockedTerm = (o = {}) => ({
  address: "t1",
  state: "live",
  turn: 3,
  status: { state: "blocked", kind: "permission", msg: TERM_MSG },
  ...o,
});
// What hc answers for a terminal: its screen and its state now.
const world = ({ screen = "", get } = {}) => {
  const w = { screen, get, keys: [], sent: [], failKeys: null };
  w.get ??= () => ({ state: "live", status: "working", turn: 4 });
  fake.exec = (cmd, args) => {
    const out = (o) => ({ code: 0, stdout: JSON.stringify(o), stderr: "" });
    if (cmd === "hc" && args[0] === "read") return out({ text: w.screen });
    if (cmd === "hc" && args[0] === "get") return out(w.get(w));
    if (cmd === "hc" && args[0] === "keys") {
      w.keys.push(args[2]);
      return w.failKeys ?? out({});
    }
    if (cmd === "hc" && args[0] === "send") {
      w.sent.push(args.at(-1));
      return out({});
    }
    return { code: 0, stdout: "", stderr: "" };
  };
  return w;
};
const mount = () => {
  const v = new Asks();
  const cx = fakeCx();
  v.init({}, cx);
  return { v, cx };
};
const asksNow = () => readState().asks;
const one = (id = "a1") => asksNow().find((a) => a.id === id);

// --- agent cards ---

test("an approval card leads with what the agent wants to do, then its question, with the ticket and its project", () => {
  seed([
    ask({
      context: "I will run the unit tests now.",
      question: "Do you want to proceed? Allow Bash: npm test",
    }),
  ]);
  seedFeed("mine", {
    rows: [
      { identifier: "HERDRAPP-7", title: "Test readme", project: { id: "p", name: "herdr-app" } },
    ],
  });
  const { v } = mount();
  const s = text(v);
  assert.match(s, /APPROVAL/);
  assert.match(s, /HERDRAPP-7/);
  assert.match(s, /Test readme/);
  assert.match(s, /herdr-app · now/);
  assert.match(s, /I will run the unit tests now\./);
  assert.match(s, /Do you want to proceed\? Allow Bash: npm test/);
});

test("a bare 'Do you want to proceed?' is not repeated under the headline", () => {
  seed([ask({ context: "I will run tests.", question: "Do you want to proceed?" })]);
  const s = text(mount().v);
  assert.match(s, /I will run tests\./);
  assert.doesNotMatch(s, /Do you want to proceed/);
});

test("a card not yet read says it is reading, a read one with nothing to show sends you to the terminal", () => {
  seed([ask({ question: "", enriched: false, options: [], kind: "UNCLEAR" })]);
  assert.match(text(mount().v), /Reading the dialog\.\.\./);
  seed([ask({ question: "", enriched: true, options: [], kind: "UNCLEAR" })]);
  assert.match(text(mount().v), /Needs you in the terminal/);
});

test("the recommended option is tagged, and a long path in an option is shortened", () => {
  const long =
    "Yes, allow reading from /Users/pascalglass/.cache/bakers/agent-homes/claude/31b14a6faf8cc524/plugins/cache/bakers/bakers/0.87.0/skills/bb-workflow/references during this session";
  seed([
    ask({
      recommended: 0,
      options: [
        { n: 1, label: long, detail: "once only" },
        { n: 2, label: "No", detail: "" },
      ],
    }),
  ]);
  const { v } = mount();
  const s = text(v);
  assert.match(s, /recommended/);
  assert.match(s, /once only/);
  assert.match(s, /…\/bb-workflow\/references/);
  assert.doesNotMatch(s, /agent-homes/);
});

test("a card with a ticket opens that ticket's run when its title is clicked; one without opens its terminal", () => {
  seed([ask()]);
  const { v } = mount();
  click(v.render(fakeCx()), "ask-a1-open");
  assert.equal(fake.shared["bakers.open.request"], "HERDRAPP-7#run");
  seed([ask({ ticket: null })]);
  fake.terminals = [blockedTerm()];
  fake.agents = [{ address: "t1", tab: "tab1", space: "sp1" }];
  const v2 = mount().v;
  click(v2.render(fakeCx()), "ask-a1-open");
  assert.deepEqual(
    log.run.map(([n]) => n),
    ["space.select", "tab.select", "agent.focus", "layout.select"],
  );
  assert.equal(fake.shared["bakery.agent"], "t1");
  assert.equal(fake.shared["bakery.screen"], "chat");
});

test("a terminal without a tab is kept first, and the Bakery mod is told to focus it", () => {
  seed([ask({ ticket: null })]);
  fake.terminals = [blockedTerm()];
  const { v } = mount();
  click(v.render(fakeCx()), "ask-a1-open");
  assert.deepEqual(log.run, [["terminal.keep", { terminal: "t1" }]]);
  assert.equal(fake.shared["bakers.pendingFocus"].address, "t1");
});

test("Open terminal on an agent that has closed marks the card Agent closed", () => {
  seed([ask({ ticket: null })]);
  fake.terminals = [];
  const { v } = mount();
  click(v.render(fakeCx()), "open-a1");
  assert.equal(one().state, "stale");
  assert.equal(one().note, "Agent closed");
  assert.doesNotMatch(text(v), /Fix readme/);
});

test("a herdr CLI card has Show in herdr, which focuses the pane in the herdr CLI", () => {
  seed([ask({ address: "cli:w1:p2", ticket: "HERDRAPP-7" })]);
  fake.exec = () => ({ code: 0, stdout: "", stderr: "" });
  const { v } = mount();
  const el = v.render(fakeCx());
  assert.match(textOf(el), /Show in herdr/);
  click(el, "open-a1");
  assert.deepEqual(log.exec.at(-1).slice(0, 2), ["herdr", ["agent", "focus", "w1:p2"]]);
  assert.equal(v.openTerminal("cli:w1:p2", null), true);
});

test("a card whose ticket page is in the app has no Open terminal button", () => {
  seed([ask()]);
  assert.equal(byId(mount().v.render(fakeCx()), "open-a1"), null);
});

test("the x dismisses a card, and a card being answered cannot be dismissed", () => {
  seed([ask(), ask({ id: "a2", address: "t2", state: "sending" })]);
  const { v } = mount();
  const el = v.render(fakeCx());
  assert.equal(byId(el, "ask-a2-x"), null);
  click(el, "ask-a1-x");
  assert.equal(one().state, "dismissed");
});

test("clicking an option presses its number and the card is delivered when the agent moves on", async () => {
  seed([ask()]);
  fake.terminals = [blockedTerm()];
  const w = world();
  const { v } = mount();
  const cx = instantCx();
  click(v.render(cx), "opt-a1-2", cx);
  assert.equal(one().state, "sending");
  assert.equal(one().answer, "No");
  assert.match(text(v), /No/);
  await cx.settle();
  assert.deepEqual(w.keys, ["2"]);
  assert.equal(one().state, "delivered");
  assert.match(text(v), /1 answered today/);
});

test("when the dialog is still there after the number, Enter is pressed too", async () => {
  seed([ask()]);
  fake.terminals = [blockedTerm()];
  let entered = false;
  const w = world({
    get: () =>
      entered
        ? { state: "live", status: "working", turn: 4 }
        : { state: "live", status: { state: "blocked", msg: TERM_MSG }, turn: 3 },
  });
  const keysOf = fake.exec;
  fake.exec = (c, a) => {
    if (c === "hc" && a[0] === "keys" && a[2] === "enter") entered = true;
    return keysOf(c, a);
  };
  ticking();
  const { v } = mount();
  const cx = instantCx();
  click(v.render(cx), "opt-a1-1", cx);
  await cx.settle();
  assert.deepEqual(w.keys, ["1", "enter"]);
  assert.equal(one().state, "delivered");
});

test("an agent that does not react fails the card with a retry, and Retry sends the same answer again", async () => {
  seed([ask()]);
  fake.terminals = [blockedTerm()];
  const w = world({
    get: () => ({ state: "live", status: { state: "blocked", msg: TERM_MSG }, turn: 3 }),
  });
  ticking();
  const { v } = mount();
  const cx = instantCx();
  click(v.render(cx), "opt-a1-1", cx);
  await cx.settle();
  assert.equal(one().state, "failed");
  assert.match(one().error, /Not delivered: the agent did not react/);
  const el = v.render(cx);
  assert.match(textOf(el), /Not delivered/);
  const before = w.keys.length;
  click(el, "retry-a1", cx);
  await cx.settle();
  assert.ok(w.keys.length > before);
  assert.equal(one().chosen.label, "Yes");
});

test("a key that cannot be pressed fails the card with the terminal's own words", async () => {
  seed([ask()]);
  fake.terminals = [blockedTerm()];
  const w = world();
  w.failKeys = { code: 1, stdout: "", stderr: "  no such\nterminal " };
  const { v } = mount();
  const cx = instantCx();
  click(v.render(cx), "opt-a1-1", cx);
  await cx.settle();
  assert.equal(one().state, "failed");
  assert.equal(one().error, "no such terminal");
});

test("an option clicked after the dialog was resolved in the terminal sends nothing and marks the card stale", () => {
  seed([ask()]);
  fake.terminals = [blockedTerm({ status: "working" })];
  const w = world();
  const { v } = mount();
  click(v.render(fakeCx()), "opt-a1-1");
  assert.equal(one().state, "stale");
  assert.equal(one().note, "Resolved in terminal");
  assert.deepEqual(w.keys, []);
});

test("a several-question dialog found at answer time turns the card into Answer in the run and presses no key", async () => {
  seed([ask()]);
  fake.terminals = [blockedTerm()];
  const w = world({ screen: "← ☐ Merge  ☐ Rating →\n1. Yes\n2. No" });
  const { v } = mount();
  const cx = instantCx();
  click(v.render(cx), "opt-a1-1", cx);
  await cx.settle();
  assert.deepEqual(w.keys, []);
  assert.equal(one().state, "pending");
  assert.equal(one().wizard, true);
  const el = v.render(cx);
  assert.match(textOf(el), /2 questions in one dialog: Merge · Rating\./);
  assert.ok(byId(el, "run-a1"));
  assert.equal(byId(el, "opt-a1-1"), null);
});

test("a dialog the person declined in the terminal ends as Declined in terminal, not as an answer", async () => {
  seed([ask()]);
  fake.terminals = [blockedTerm()];
  world({ screen: "❯ do it\nUser declined to answer questions" });
  const { v } = mount();
  const cx = instantCx();
  click(v.render(cx), "opt-a1-1", cx);
  await cx.settle();
  assert.equal(one().state, "stale");
  assert.equal(one().note, "Declined in terminal");
  assert.equal(one().answer, null);
});

test("an agent that closes right after the answer counts the card as delivered", async () => {
  seed([ask()]);
  fake.terminals = [blockedTerm()];
  world({ get: () => ({ state: "closed", status: "working", turn: 3 }) });
  const { v } = mount();
  const cx = instantCx();
  click(v.render(cx), "opt-a1-1", cx);
  await cx.settle();
  assert.equal(one().state, "delivered");
});

test("Other answer opens a text box; Enter sends the typed text into the dialog", async () => {
  seed([ask({ kind: "DECISION", options: [{ n: 1, label: "Postgres", detail: "" }] })]);
  fake.terminals = [blockedTerm()];
  const w = world();
  const { v } = mount();
  const cx = instantCx();
  let el = v.render(cx);
  assert.match(textOf(el), /Other answer/);
  click(el, "other-a1", cx);
  el = v.render(cx);
  assert.match(textOf(el), /Cancel/);
  assert.ok(has(el, "input"));
  v.input.set_value("  Use MySQL ");
  v.input._h.change(null, cx);
  assert.equal(v.otherText, "  Use MySQL ");
  v.input._h.submit(null, cx);
  await cx.settle();
  assert.deepEqual(w.sent, ["Use MySQL"]);
  assert.equal(one().state, "delivered");
  assert.equal(one().answer, "Use MySQL");
  assert.equal(v.other, null);
  assert.equal(v.input.value(), "");
});

test("Cancel closes the text box, and an empty text sends nothing", () => {
  seed([ask({ kind: "QUESTION", options: [] })]);
  fake.terminals = [blockedTerm()];
  const w = world();
  const { v } = mount();
  const cx = fakeCx();
  click(v.render(cx), "other-a1", cx);
  assert.match(text(v), /Cancel/);
  v.input.set_value("   ");
  v.input._h.change(null, cx);
  v.input._h.submit(null, cx);
  assert.deepEqual(w.sent, []);
  click(v.render(cx), "other-a1", cx);
  assert.equal(v.other, null);
  assert.match(text(v), /Answer/);
});

test("a card with no options of its own offers Answer, an approval or unclear one offers no typed answer", () => {
  seed([
    ask({ id: "q", kind: "QUESTION", options: [] }),
    ask({ id: "u", address: "t3", kind: "UNCLEAR", options: [], ticket: null }),
    ask({ id: "p", address: "t4", kind: "APPROVAL" }),
  ]);
  const el = mount().v.render(fakeCx());
  assert.ok(byId(el, "other-q"));
  assert.equal(textOf(byId(el, "other-q")), "Answer");
  assert.equal(byId(el, "other-u"), null);
  assert.equal(byId(el, "other-p"), null);
});

test("a typed answer that is not delivered fails the card, and Retry types it again", async () => {
  seed([ask({ kind: "QUESTION", options: [] })]);
  fake.terminals = [blockedTerm()];
  const w = world({
    get: () => ({ state: "live", status: { state: "blocked", msg: TERM_MSG }, turn: 3 }),
  });
  ticking();
  const { v } = mount();
  const cx = instantCx();
  v.sendText(ask({ kind: "QUESTION", options: [] }), "Blue", cx);
  await cx.settle();
  assert.equal(one().state, "failed");
  click(v.render(cx), "retry-a1", cx);
  await cx.settle();
  assert.deepEqual(w.sent, ["Blue", "Blue"]);
});

test("a typed answer that hc refuses fails the card with its message", async () => {
  seed([ask({ kind: "QUESTION", options: [] })]);
  fake.terminals = [blockedTerm()];
  fake.exec = () => ({ code: 1, stdout: "", stderr: "" });
  const { v } = mount();
  const cx = instantCx();
  v.sendText(ask(), "Blue", cx);
  await cx.settle();
  assert.equal(one().error, "Could not send the answer");
});

test("Retry on a card whose agent already moved on says it was picked up late", () => {
  seed([
    ask({ state: "failed", error: "x", sent_turn: 3, chosen: { n: 1, label: "Yes", detail: "" } }),
  ]);
  fake.terminals = [blockedTerm({ turn: 5 })];
  const { v } = mount();
  v.retry(one(), fakeCx());
  assert.equal(one().state, "delivered");
  assert.equal(one().note, "Picked up late");
});

test("Retry on a card nothing was chosen on puts it back to pending", () => {
  seed([ask({ state: "failed", error: "x" })]);
  fake.terminals = [blockedTerm()];
  const { v } = mount();
  v.retry(one(), fakeCx());
  assert.equal(one().state, "pending");
  assert.equal(one().error, null);
});

test("answering a herdr CLI dialog checks the prompt first and presses the key with the herdr CLI", async () => {
  seed([ask({ address: "cli:w1:p2", msg: "", ticket: null })]);
  fake.shared["bakers.cli"] = [{ pane: "w1:p2", status: "blocked", cwd: "/x" }];
  const sent = [];
  let pressed = false;
  fake.exec = (cmd, args) => {
    sent.push([cmd, ...args].join(" "));
    if (args[0] === "agent")
      return {
        code: 0,
        stdout: JSON.stringify({
          result: { agent: { agent_status: pressed ? "working" : "blocked" } },
        }),
        stderr: "",
      };
    if (args[1] === "send-keys") pressed = true;
    return { code: 0, stdout: "", stderr: "" };
  };
  const { v } = mount();
  const cx = instantCx();
  click(v.render(cx), "opt-a1-2", cx);
  await cx.settle();
  assert.ok(sent.includes("herdr pane send-keys w1:p2 2"));
  assert.equal(one().state, "delivered");
});

test("a herdr CLI dialog that changed before the key is pressed fails with 'The prompt changed'", async () => {
  seed([ask({ address: "cli:w1:p2", msg: "", ticket: null })]);
  fake.shared["bakers.cli"] = [{ pane: "w1:p2", status: "blocked", cwd: "/x" }];
  fake.exec = (_c, args) => ({
    code: 0,
    stdout:
      args[0] === "agent" ? JSON.stringify({ result: { agent: { agent_status: "idle" } } }) : "",
    stderr: "",
  });
  const { v } = mount();
  const cx = instantCx();
  click(v.render(cx), "opt-a1-1", cx);
  await cx.settle();
  assert.equal(one().state, "failed");
  assert.equal(one().error, "The prompt changed. Look at the terminal.");
});

test("typed text into a herdr CLI dialog that changed fails with 'The prompt changed'", async () => {
  seed([ask({ address: "cli:w1:p2", msg: "", ticket: null, kind: "QUESTION", options: [] })]);
  fake.shared["bakers.cli"] = [{ pane: "w1:p2", status: "blocked", cwd: "/x" }];
  fake.exec = (_c, args) => ({ code: 1, stdout: "", stderr: args[0] === "agent" ? "gone" : "" });
  const { v } = mount();
  const cx = instantCx();
  v.sendText(one(), "hi", cx);
  await cx.settle();
  assert.equal(one().error, "The prompt changed. Look at the terminal.");
});

test("a card for several questions in a herdr CLI run has no Answer in the run button", () => {
  seed([ask({ address: "cli:w1:p2", wizard: true, options: [], ticket: "HERDRAPP-7" })]);
  assert.equal(byId(mount().v.render(fakeCx()), "run-a1"), null);
});

// --- ticket cards ---

const T0 = Date.now();
const row = (o = {}) => ({
  identifier: "HERDRAPP-12",
  title: "Test readme",
  state: "plan",
  project: { id: "p1", name: "herdr-app" },
  attention: "question",
  changed: T0,
  run: { number: 3, state: "stopped" },
  ...o,
});
// bakers as the cards use it: the comments through JSON:API (`reads` is what was asked, per request), the writes
// through `bakers tools`.
const bakers = ({ comments = [], failRead = null, failTool = null, missing = false } = {}) => {
  const b = { reads: [], writes: [], comments, failRead, failTool };
  bakersWorld(
    (u) => {
      if (u.includes("/bb_ticket/"))
        return { data: missing ? [] : [res("bb_ticket--bb_ticket", "u1", { identifier: "X" })] };
      if (u.includes("IS NULL")) return { data: [] };
      b.reads.push({
        ticket: /value\]=([^&]+)/.exec(u)?.[1],
        type: [...u.matchAll(/value\]\[\]=([^&]+)/g)].map((m) => m[1]),
        newest: Number(/page\[limit\]=(\d+)/.exec(u)?.[1]),
      });
      if (b.failRead) return refused(500, b.failRead);
      return {
        data: b.comments.map((c, i) =>
          res("bb_comment--bb_comment", `c${i}`, {
            bb_comment_type: "comment",
            body: c.body,
            created: new Date(1e12 + i * 1000).toISOString(),
          }),
        ),
      };
    },
    (cmd, args) => {
      assert.equal(cmd, "bakers");
      const data = JSON.parse(args[args.indexOf("--data") + 1]);
      b.writes.push([args[1], data]);
      if (b.failTool === args[1]) return { code: 1, stdout: "", stderr: "write refused" };
      return { code: 0, stdout: JSON.stringify({ ok: true }), stderr: "" };
    },
  );
  return b;
};
const load = async (rows, b = bakers()) => {
  seedFeed("mine", { at: 1, rows });
  const { v, cx } = mount();
  for (const tm of cx.timers.filter((x) => x.once)) tm.f(cx);
  await cx.settle();
  return { v, cx, b };
};
const CHOICES =
  '# Question\n\n1. **Greeting.** Hello or Moin?\n   - a) "Moin" (**recommended**: it fits)\n   - b) "Hello"\n2. **Approval.** Fit?\n   - a) Yes (**recommended**)\n   - b) No\n';

test("a question card reads the newest # Question comment and asks for the questions' comments only", async () => {
  const b = bakers({
    comments: [{ body: "# Question\n1. Which colour?" }, { body: "later remark" }],
  });
  const { v } = await load([row()], b);
  assert.deepEqual(b.reads, [{ ticket: "HERDRAPP-12", type: ["comment"], newest: 5 }]);
  const s = text(v);
  assert.match(s, /QUESTION/);
  assert.match(s, /Which colour\?/);
  assert.doesNotMatch(s, /later remark/);
  assert.match(s, /herdr-app · now/);
});

test("a ticket card says it is reading until its comment arrives", () => {
  seedFeed("mine", { rows: [row()] });
  bakers();
  const { v } = mount();
  assert.match(text(v), /Reading the ticket\.\.\./);
});

test("a ticket card whose comment cannot be read says why, and one with no comment says so", async () => {
  const { v } = await load([row()], bakers({ failRead: "boom" }));
  assert.match(text(v), /Could not read the comment: boom/);
  const { v: v2 } = await load([row({ identifier: "X-2" })], bakers({ comments: [] }));
  assert.match(text(v2), /No comment found\./);
});

test("a ticket card of a ticket that is gone shows the tool's message", async () => {
  const { v } = await load([row({ identifier: "X-3" })], bakers({ missing: true }));
  assert.match(
    text(v),
    /Could not read the comment: Invalid input: Ticket X-3 does not exist or is not readable\./,
  );
});

test("a plan card shows the newest plan, and Approve plan needs a second click to move the ticket to working", async () => {
  const b = bakers({ comments: [{ body: "# Plan\n\nStep one" }] });
  const { v, cx } = await load([row({ attention: "plan_ready" })], b);
  assert.deepEqual(b.reads[0].type, ["plan"]);
  assert.equal(b.reads[0].newest, 1);
  const k = v.key(row({ attention: "plan_ready" }));
  let el = v.render(cx);
  assert.match(textOf(el), /PLAN/);
  assert.match(textOf(el), /Step one/);
  assert.equal(textOf(byId(el, `approve-${k}`)), "Approve plan");
  click(el, `approve-${k}`, cx);
  assert.deepEqual(b.writes, []);
  el = v.render(cx);
  assert.equal(textOf(byId(el, `approve-${k}`)), "Click again to approve");
  click(el, `approve-${k}`, cx);
  await cx.settle();
  assert.deepEqual(b.writes, [
    ["bakers_ticket_transition", { ticket: "HERDRAPP-12", state: "working" }],
  ]);
  assert.doesNotMatch(text(v), /HERDRAPP-12/);
});

test("the plan approval disarms after 4 seconds", async () => {
  const { v, cx, b } = await load(
    [row({ attention: "plan_ready" })],
    bakers({ comments: [{ body: "p" }] }),
  );
  const k = v.key(row({ attention: "plan_ready" }));
  click(v.render(cx), `approve-${k}`, cx);
  const real = Date.now;
  Date.now = () => real() + 5000;
  assert.equal(textOf(byId(v.render(cx), `approve-${k}`)), "Approve plan");
  click(v.render(cx), `approve-${k}`, cx);
  assert.deepEqual(b.writes, []);
});

test("a review card is information only: its summary and no buttons", async () => {
  const b = bakers({ comments: [{ body: "# Summary\n\nAll green" }] });
  const { v, cx } = await load([row({ attention: "review" })], b);
  assert.deepEqual(b.reads[0].type, ["summary"]);
  const el = v.render(cx);
  assert.match(textOf(el), /REVIEW/);
  assert.match(textOf(el), /All green/);
  const k = v.key(row({ attention: "review" }));
  assert.equal(byId(el, `answer-${k}`), null);
  assert.equal(byId(el, `approve-${k}`), null);
});

test("a question with no choices: Answer opens a box, Cancel closes it, and an empty answer sends nothing", async () => {
  const b = bakers({ comments: [{ body: "# Question\n1. Which colour?" }] });
  const { v, cx } = await load([row()], b);
  const k = v.key(row());
  click(v.render(cx), `answer-${k}`, cx);
  const el = v.render(cx);
  assert.ok(has(el, "ta"));
  assert.equal(textOf(byId(el, `send-${k}`)), "Send answer");
  click(el, `send-${k}`, cx);
  await cx.settle();
  assert.deepEqual(b.writes, []);
  click(el, `cancel-${k}`, cx);
  assert.ok(!has(v.render(cx), "ta"));
  assert.equal(v.answering, null);
});

test("Enter in the answer box sends the answer, and the card goes", async () => {
  const b = bakers({ comments: [{ body: "# Question\n1. Which colour?" }] });
  const { v, cx } = await load([row()], b);
  const k = v.key(row());
  click(v.render(cx), `answer-${k}`, cx);
  v.reply.set_value("  Blue ");
  v.reply._h.submit(null, cx);
  await cx.settle();
  assert.deepEqual(
    b.writes.map(([t, d]) => [t, d.body ?? d.labels_remove]),
    [
      ["bakers_comment_create", "Blue"],
      ["bakers_ticket_update", ["Question"]],
    ],
  );
  assert.equal(v.answering, null);
  assert.equal(v.reply.value(), "");
  assert.equal(readState().answered.length, 1);
  assert.match(text(v), /1 answered today/);
});

test("Enter in the answer box does nothing when the ticket no longer waits", async () => {
  const b = bakers({ comments: [{ body: "# Question\n1. x" }] });
  const { v, cx } = await load([row()], b);
  v.answering = "gone:question:1";
  v.reply.set_value("x");
  v.reply._h.submit(null, cx);
  await cx.settle();
  assert.deepEqual(b.writes, []);
});

test("a failed write keeps the card with the error, and the answer can be sent again", async () => {
  const b = bakers({
    comments: [{ body: "# Question\n1. Which colour?" }],
    failTool: "bakers_ticket_update",
  });
  const { v, cx } = await load([row()], b);
  const k = v.key(row());
  click(v.render(cx), `answer-${k}`, cx);
  v.reply.set_value("Blue");
  click(v.render(cx), `send-${k}`, cx);
  await cx.settle();
  assert.match(text(v), /write refused/);
  assert.match(text(v), /Which colour\?/);
  assert.equal(readState().answered.length, 0);
});

test("a question with choices shows each question with its options, the recommended ones picked", async () => {
  const { v, cx } = await load([row()], bakers({ comments: [{ body: CHOICES }] }));
  const k = v.key(row());
  const el = v.render(cx);
  const s = textOf(el);
  assert.match(s, /1\. Greeting/);
  assert.match(s, /Hello or Moin\?/);
  assert.match(s, /2\. Approval/);
  assert.deepEqual(v.picks.get(k), { 1: "a", 2: "a" });
  assert.ok(byId(el, `q-${k}-1-b`));
  assert.equal(byId(el, `answer-${k}`), null);
});

test("picking another option changes the pick, and Send answers writes the picks as the comment", async () => {
  const b = bakers({ comments: [{ body: CHOICES }] });
  const { v, cx } = await load([row()], b);
  const k = v.key(row());
  click(v.render(cx), `q-${k}-1-b`, cx);
  assert.deepEqual(v.picks.get(k), { 1: "b", 2: "a" });
  click(v.render(cx), `sendq-${k}`, cx);
  await cx.settle();
  assert.equal(b.writes[0][0], "bakers_comment_create");
  assert.equal(b.writes[0][1].body, '1. Greeting: b) "Hello"\n2. Approval: a) Yes');
  assert.equal(b.writes[1][0], "bakers_ticket_update");
});

test("Add a note puts the note after the picks; No note closes the box", async () => {
  const b = bakers({ comments: [{ body: CHOICES }] });
  const { v, cx } = await load([row()], b);
  const k = v.key(row());
  click(v.render(cx), `note-${k}`, cx);
  const el = v.render(cx);
  assert.ok(has(el, "ta"));
  assert.equal(byId(el, `note-${k}`), null);
  assert.equal(textOf(byId(el, `cancel-${k}`)), "No note");
  v.reply.set_value("thanks");
  click(el, `sendq-${k}`, cx);
  await cx.settle();
  assert.match(b.writes[0][1].body, /\n\nthanks$/);
  const { v: v2, cx: cx2 } = await load(
    [row({ identifier: "Z-1" })],
    bakers({ comments: [{ body: CHOICES }] }),
  );
  const k2 = v2.key(row({ identifier: "Z-1" }));
  click(v2.render(cx2), `note-${k2}`, cx2);
  click(v2.render(cx2), `cancel-${k2}`, cx2);
  assert.ok(!has(v2.render(cx2), "ta"));
});

test("the x hides a ticket card until the next change; a card being written has no x and shows a spinner", async () => {
  const { v, cx } = await load(
    [row(), row({ identifier: "H-2", attention: "review" })],
    bakers({ comments: [{ body: "c" }] }),
  );
  const k = v.key(row());
  click(v.render(cx), `tk-${k}-x`, cx);
  assert.doesNotMatch(text(v), /HERDRAPP-12/);
  assert.match(text(v), /H-2/);
  const k2 = v.key(row({ identifier: "H-2", attention: "review" }));
  v.writes.set(k2, { busy: true });
  const el = v.render(cx);
  assert.equal(byId(el, `tk-${k2}-x`), null);
  assert.ok(has(el, "svg"));
});

test("a ticket card opens its ticket page when its title is clicked", async () => {
  const { v, cx } = await load([row()], bakers({ comments: [{ body: "c" }] }));
  click(v.render(cx), `tk-${v.key(row())}-open`, cx);
  assert.equal(fake.shared["bakers.open.request"], "HERDRAPP-12");
  v.openTicket("HERDRAPP-12", "ask");
  assert.equal(fake.shared["bakers.open.request"], "HERDRAPP-12#ask");
});

test("a ticket card loads its comment once per change, and again when the ticket changes", async () => {
  const b = bakers({ comments: [{ body: "c" }] });
  const { cx } = await load([row()], b);
  for (const tm of cx.timers.filter((x) => !x.once)) tm.f(cx);
  await cx.settle();
  assert.equal(b.reads.length, 1);
  seedFeed("mine", { rows: [row({ changed: T0 + 1000 })] });
  for (const tm of cx.timers.filter((x) => !x.once)) tm.f(cx);
  await cx.settle();
  assert.equal(b.reads.length, 2);
});

// --- the screen ---

test("the screen says it waits for bakers data, and shows bakers' error", () => {
  const { v } = mount();
  assert.match(text(v), /Waiting for bakers data/);
  assert.match(text(v), /Nothing waits for you\./);
  seedFeed("mine", { rows: [], error: "offline" });
  assert.match(text(v), /bakers: offline/);
  assert.doesNotMatch(text(v), /Waiting for bakers data/);
});

test("the header counts what waits and what was answered today", () => {
  seed([ask(), ask({ id: "d", address: "t9", state: "delivered", answered_at: Date.now() })]);
  seedFeed("mine", { rows: [row({ identifier: "Q-1", attention: "review" })] });
  assert.match(text(mount().v), /2 waiting · 1 answered today/);
});

test("project chips list the projects that wait and filter the cards; a click is remembered", async () => {
  seed([ask({ ticket: "A-1" })]);
  seedFeed("mine", {
    rows: [
      row({ identifier: "A-1", attention: "review", project: { id: "pa", name: "Alpha" } }),
      row({ identifier: "B-1", attention: "review", project: { id: "pb", name: "Beta" } }),
    ],
  });
  const { v, cx } = mount();
  let el = v.render(cx);
  assert.match(textOf(byId(el, "ap-all")), /All projects 3/);
  assert.match(textOf(byId(el, "ap-pa")), /Alpha 2/);
  assert.match(textOf(byId(el, "ap-pb")), /Beta 1/);
  click(el, "ap-pb", cx);
  assert.equal(fake.shared["bakers.ask.project"], "pb");
  el = v.render(cx);
  assert.match(textOf(el), /B-1/);
  assert.doesNotMatch(textOf(el), /A-1/);
  click(el, "ap-all", cx);
  assert.equal(fake.shared["bakers.ask.project"], null);
});

test("on a ticket page only that project's cards show, with its own header and empty text", () => {
  fake.shared["bakers.detail"] = { project: "pa" };
  seedFeed("mine", {
    rows: [
      row({ identifier: "A-1", attention: "review", project: { id: "pa", name: "Alpha" } }),
      row({ identifier: "B-1", attention: "review", project: { id: "pb", name: "Beta" } }),
    ],
  });
  const { v } = mount();
  assert.match(text(v), /1 waiting in Alpha/);
  assert.doesNotMatch(text(v), /B-1/);
  assert.equal(byId(v.render(fakeCx()), "ap-all"), null);
  fake.shared["bakers.detail"] = { project: "pz" };
  assert.match(text(v), /0 waiting in this project/);
  assert.match(text(v), /Nothing in this project waits for you\./);
});

test("a wide page puts agents and tickets in two columns, each with its own empty text; a narrow one stacks what there is", () => {
  seed([ask()]);
  seedFeed("mine", { rows: [] });
  const { v, cx } = mount();
  assert.doesNotMatch(text(v, cx), /TICKETS WAITING/);
  assert.match(text(v, cx), /AGENTS WAITING/);
  const el = v.render(cx);
  el._h.on_size_change({ width: 1200 }, cx);
  assert.equal(v.width, 1200);
  assert.ok(cx.notified > 0);
  const s = text(v, cx);
  assert.match(s, /AGENTS WAITING/);
  assert.match(s, /TICKETS WAITING/);
  assert.match(s, /No ticket waits for you\./);
  fake.settings = { zoom: 2 };
  assert.doesNotMatch(text(v, cx), /TICKETS WAITING/);
  fake.settings = { zoom: 1 };
  const n = cx.notified;
  v.render(cx)._h.on_size_change({ width: 1200.4 }, cx);
  assert.equal(cx.notified, n);
});

test("the two timers: the first loads the comments, the two-second one reads the terminals and loads again", async () => {
  fake.terminals = [blockedTerm()];
  seedFeed("mine", { rows: [] });
  const b = bakers();
  fake.exec = (cmd) =>
    cmd === "hc" ? { code: 0, stdout: JSON.stringify({ text: "" }), stderr: "" } : b;
  const { v, cx } = mount();
  const every = cx.timers.find((t) => !t.once);
  assert.equal(every.ms, 2000);
  every.f(cx);
  assert.equal(asksNow().length, 1);
  assert.ok(cx.notified > 0);
  assert.equal(asksNow()[0].kind, "APPROVAL");
  assert.match(text(v), /Allow Bash: npm test/);
});

// --- the view cases of bakers-ask.test.mjs ---

// The panel with the stubbed app: a question card reads its comment and an answer builds the two writes.
test("the panel shows a bakers question and answers it with a comment, then unfreezes", async () => {
  reset();
  seedFeed("mine", {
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
  });
  bakersWorld(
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
  const k = v.key(feedOf("mine").rows[0]);
  byId(el, `answer-${k}`)._h.on_click(null, cx);
  v.reply.set_value("Blue");
  el = v.render(cx);
  byId(el, `send-${k}`)._h.on_click(null, cx);
  await cx.settle();
  const writes = log.exec.map(([, a]) => a[1]).filter((t) => t?.startsWith("bakers_"));
  assert.deepEqual(writes, ["bakers_comment_create", "bakers_ticket_update"]);
  assert.doesNotMatch(textOf(v.render(cx)), /Which colour\?/);
});

// VOLKSTHEAT-1 (2026-12-01): a dialog of two questions (Merge, Rating) only said "Answer them in the terminal".
test("several questions in one dialog: Answer in the run opens the run, whose chat card takes them", async () => {
  const { theme } = await import("herdr");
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

// --- the route and the shared writes (Task 12) ---

test("the route ask.screen draws the Asks, whose timers start as today: once after 50 ms, then every 2 s", () => {
  assert.equal(viewOf("ask.screen"), Asks);
  const { cx } = mount();
  assert.deepEqual(
    cx.timers.map((t) => [t.ms, Boolean(t.once)]),
    [
      [50, true],
      [2000, false],
    ],
  );
});

test("an answer from a card sends bakers_comment_create, then bakers_ticket_update, with today's payloads", async () => {
  const { v, cx } = await load(
    [row()],
    bakers({ comments: [{ body: "# Question\n1. Which colour?" }] }),
  );
  const k = v.key(row());
  click(v.render(cx), `answer-${k}`, cx);
  v.reply.set_value("Blue");
  click(v.render(cx), `send-${k}`, cx);
  await cx.settle();
  assert.deepEqual(tools(), [
    ["bakers_comment_create", { ticket: "HERDRAPP-12", type: "comment", body: "Blue" }],
    ["bakers_ticket_update", { ticket: "HERDRAPP-12", labels_remove: ["Question"], frozen: false }],
  ]);
});

// Review Focus 5: a two-step write that fails half-way (comment posted, unfreeze refused).
test("a ticket answer whose unfreeze fails keeps its card with the error and does not hide it; a second send posts again only on the person's press", async () => {
  const b = bakers({
    comments: [{ body: "# Question\n1. Which colour?" }],
    failTool: "bakers_ticket_update",
  });
  const { v, cx } = await load([row()], b);
  const k = v.key(row());
  click(v.render(cx), `answer-${k}`, cx);
  v.reply.set_value("Blue");
  click(v.render(cx), `send-${k}`, cx);
  await cx.settle();
  const el = v.render(cx);
  assert.equal(textOf(byId(el, `tk-${k}`)).includes("write refused"), true);
  assert.equal(v.hidden.has(k), false);
  assert.deepEqual(v.writes.get(k), { error: "write refused" });
  assert.equal(readState().answered.length, 0);
  assert.deepEqual(
    b.writes.map(([t]) => t),
    ["bakers_comment_create", "bakers_ticket_update"],
  );
  // The timers run on: nothing is sent again by itself.
  for (const tm of cx.timers) tm.f(cx);
  await cx.settle();
  assert.equal(b.writes.length, 2);
  // The person presses Send answer again: the comment and the update go again, in order.
  click(v.render(cx), `send-${k}`, cx);
  await cx.settle();
  assert.deepEqual(
    b.writes.map(([t]) => t),
    [
      "bakers_comment_create",
      "bakers_ticket_update",
      "bakers_comment_create",
      "bakers_ticket_update",
    ],
  );
});

test("the card shows the Asks' words for a failed write", async () => {
  const garble = () => {
    const answer = fake.exec;
    fake.exec = (cmd, args, opts) =>
      cmd === "bakers" && args[0] === "tools"
        ? { code: 0, stdout: "not json", stderr: "" }
        : answer(cmd, args, opts);
  };
  // The comment of an answer.
  const q = await load([row()], bakers({ comments: [{ body: "# Question\n1. Which colour?" }] }));
  garble();
  const k = q.v.key(row());
  click(q.v.render(q.cx), `answer-${k}`, q.cx);
  q.v.reply.set_value("Blue");
  click(q.v.render(q.cx), `send-${k}`, q.cx);
  await q.cx.settle();
  assert.match(
    textOf(byId(q.v.render(q.cx), `tk-${k}`)),
    /bakers returned unreadable output for tool_api__bakers_comment_create/,
  );
  // A plan approval.
  const plan = row({ identifier: "P-1", attention: "plan_ready" });
  const p = await load([plan], bakers({ comments: [{ body: "# Plan" }] }));
  garble();
  const kp = p.v.key(plan);
  click(p.v.render(p.cx), `approve-${kp}`, p.cx);
  click(p.v.render(p.cx), `approve-${kp}`, p.cx);
  await p.cx.settle();
  assert.match(
    textOf(byId(p.v.render(p.cx), `tk-${kp}`)),
    /bakers returned unreadable output for tool_api__bakers_ticket_transition/,
  );
});
