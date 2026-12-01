// The reply box's context bar (from the session log and Claude Code's /context), the shared view pieces
// (light, segmented control, outline button, chips) and the terminal io the answer cards use.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { reset, byId, textOf } from "../../fixtures/bakery.ts";

const { theme } = await import("herdr");
const ui = await import("../../../mods/bakers/ui/components/marks.js");

beforeEach(reset);
const t = theme();

// --- ui ---

test("the light of a ticket is a spinner when working and a coloured dot or a ring otherwise", () => {
  assert.equal(ui.lightMark("working", t).tag, "svg");
  assert.equal(ui.lightMark("blocked", t)._a.bg, "#blocked");
  assert.equal(ui.lightMark("waiting", t)._a.bg, ui.YELLOW);
  assert.equal(ui.lightMark("running", t)._a.bg, "#done");
  assert.equal(ui.lightMark("idle", t)._a.border_color, "#dim");
});

test("a kind chip names the dialog (QUESTION, PLAN, REVIEW, APPROVAL, REPLY), an unknown kind in capitals", () => {
  const label = (k) => textOf(ui.kindChip(k, t));
  assert.deepEqual(["question", "plan_ready", "review", "blocked", "turn", "odd"].map(label), [
    "QUESTION",
    "PLAN",
    "REVIEW",
    "APPROVAL",
    "REPLY",
    "ODD",
  ]);
  const real = { blocked: "#ff9f0a", muted: "#888888" }; // a real theme has no key named like a colour
  assert.equal(ui.kindChip("question", real)._a.bg, "#ff9f0a");
  assert.equal(ui.kindChip("plan_ready", real)._a.bg, ui.YELLOW);
  assert.equal(ui.kindChip("review", real)._a.bg, "#888888");
});

test("a label chip, mono text and a row show their text", () => {
  assert.equal(textOf(ui.labelChip("bug", t)), "bug");
  assert.equal(textOf(ui.mono("abc", t)), "abc");
  assert.equal(textOf(ui.row("a", "b")), "a b");
});

test("a segmented control picks the clicked option, not the current or a disabled one, and shows a badge count", () => {
  const picked = [];
  const c = {
    notified: 0,
    notify() {
      this.notified++;
    },
  };
  const seg = ui.segmented(
    t,
    "a",
    [
      ["a", "Ticket"],
      ["b", "Run", false, 3],
      ["c", "Ask", true],
    ],
    (k) => picked.push(k),
    "s",
    { b: "the run" },
  );
  byId(seg, "s-b")._h.on_click({}, c);
  assert.deepEqual(picked, ["b"]);
  assert.equal(c.notified, 1);
  assert.equal(byId(seg, "s-a")._h.on_click, undefined);
  assert.equal(byId(seg, "s-c")._h.on_click, undefined);
  assert.equal(byId(seg, "s-b")._a.tooltip, "the run");
  assert.equal(textOf(byId(seg, "s-b")), "Run 3");
  assert.equal(textOf(byId(seg, "s-a")), "Ticket");
});

test("an outline button runs its action on click without letting the click through, none when off", () => {
  let n = 0;
  const stops = [];
  const c = { stop_propagation: () => stops.push(1) };
  const b = ui.outline("o", "Run", t, () => n++);
  b._h.on_mouse_down({}, c);
  b._h.on_click({}, c);
  assert.equal(n, 1);
  assert.equal(stops.length, 2);
  const off = ui.outline("o2", "Run", t, () => n++, { off: true });
  assert.equal(off._h.on_click, undefined);
  assert.equal(ui.outline("o3", "Run", t, () => {}, { on: true })._a.border_color, "#accent");
});
