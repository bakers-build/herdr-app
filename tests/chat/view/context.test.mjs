// The context dialog over the chat: Claude Code's /context for the agent's session.
// Copied from tests-bakery/ctxview.test.mjs (plan map M5); the view is the route chat.context.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { fake, log, reset, byId, textOf, fakeCx, useBakery } from "../../fixtures/bakery.ts";

const { props } = await import("herdr");
const { ContextView } = await import("../../../mods/bakers/chat/view/context.js");

useBakery();

const PATH = "/h/.claude/projects/-p/ab12.jsonl";
const REPORT = `**Model:** claude-opus-5-5
**Tokens:** 56.2k / 200k (28%)

### Estimated usage by category

| Category | Tokens | Percentage |
|---|---|---|
| System prompt | 4.1k | 2.0% |
| Messages | 50k | 25% |
| Something new | 2.1k | 1.0% |
| Free space | 120k | 60% |
| Autocompact buffer | 24k | 12% |

### Other
`;
const ok = (stdout = "") => ({ code: 0, stdout, stderr: "" });
// The two asks of the view: the session's folder, then /context in it.
const claude = (answer) => (_c, args) =>
  args[1].includes("claude -p") ? answer(args) : ok('"cwd":"/w/tree"\n');

const open = async () => {
  const cx = fakeCx();
  const v = new ContextView();
  v.init(props(), cx);
  const before = textOf(v.render(cx));
  await cx.settle();
  return { v, cx, before, after: textOf(v.render(cx)) };
};

beforeEach(() => {
  reset();
  fake.props = { path: PATH, overlay: "ov-ctx" };
});

test("while Claude Code is asked, the dialog says so; then it shows the use, what is left and each category", async () => {
  fake.exec = claude(() => ok(JSON.stringify({ result: REPORT })));
  const { before, after, cx } = await open();
  assert.match(before, /Context · …/);
  assert.match(before, /Asking Claude Code for this session's \/context…/);
  assert.match(after, /Context · Opus 5.5/);
  assert.match(after, /56\.2K of 200K tokens · 28%/);
  assert.match(after, /120k left before auto-compaction/);
  for (const name of [
    "System prompt",
    "Messages",
    "Something new",
    "Free space",
    "Autocompact buffer",
  ])
    assert.ok(after.includes(name), name);
  assert.match(after, /4\.1k · 2%/);
  assert.match(after, /50k · 25%/);
  assert.match(after, /nothing was sent to the model or written/);
  assert.ok(cx.notified >= 1, "redrawn once the answer is in");
});

test("the window's size is shared for the reply box's bar; nothing shared when there is no report", async () => {
  fake.exec = claude(() => ok(JSON.stringify({ result: REPORT })));
  await open();
  assert.equal(fake.shared[`bakers.ctx.window.${PATH}`], 200000);
  reset();
  fake.props = { path: PATH, overlay: "ov-ctx" };
  fake.exec = claude(() => ok(JSON.stringify({ result: "hello" })));
  const { after } = await open();
  assert.match(after, /gave no numbers/);
  assert.equal(fake.shared[`bakers.ctx.window.${PATH}`], undefined);
});

test("a session that cannot be found says so", async () => {
  fake.exec = () => ok("");
  const { after } = await open();
  assert.match(after, /This agent's session was not found\./);
  assert.match(after, /Context · …/);
});

test("when Claude Code fails, its message is shown", async () => {
  fake.exec = claude(() => ({ code: 1, stdout: "", stderr: "claude: not logged in\n" }));
  const { after } = await open();
  assert.match(after, /claude: not logged in/);
});

test("a thrown error is shown instead of leaving the dialog asking", async () => {
  fake.exec = () => {
    throw new Error("spawn failed");
  };
  const { after } = await open();
  assert.match(after, /spawn failed/);
});

test("Close closes the dialog's overlay", async () => {
  fake.exec = claude(() => ok(JSON.stringify({ result: REPORT })));
  const { v } = await open();
  byId(v.render(fakeCx()), "ctx-close")._h.on_click();
  assert.deepEqual(log.closed, ["ov-ctx"]);
});
