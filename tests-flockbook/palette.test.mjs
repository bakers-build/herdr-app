import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { fake, log, reset } from "./stub/herdr.mjs";
import { byId } from "./stub/ui.mjs";
import { fakeCx } from "./fake-cx.mjs";
import {
  frontTicket,
  togglePalette,
  PaletteView,
  KEY_PALETTE,
  KEY_SWITCHER,
} from "../mods/flockbook/palette.js";
import { command } from "../mods/flockbook/top.js";

const row = (identifier, extra = {}) => ({
  identifier,
  title: `Title ${identifier}`,
  state: "qualification",
  project: { id: "p1", name: "herdr-app" },
  labels: [],
  frozen: false,
  branch: `feat/${identifier.toLowerCase()}`,
  attention: null,
  run: null,
  ...extra,
});
const view = (ticket) => {
  fake.props = { view: "palette", ticket, overlay: "ov1" };
  const cx = fakeCx();
  cx.focus_handle = () => ({ release() {} });
  return new PaletteView(cx);
};
const labels = (v) =>
  v
    .items()
    .filter((x) => !x.id.startsWith("n-"))
    .map((x) => `${x.label}${x.off ? " (off)" : ""}`);

beforeEach(() => {
  reset();
  fake.shared["bakers.tickets"] = {
    rows: [
      row("HA-1"),
      row("HA-2", { attention: "plan_ready", run: { number: 7, state: "running" } }),
    ],
  };
});

test("the ticket in front: the ticket page's beats the chat's run log; elsewhere none", () => {
  fake.shared["bakers.chat.log"] = { identifier: "HA-2" };
  fake.shared["flockbook.screen"] = "chat";
  fake.shared["bakers.detail"] = { identifier: "HA-1" };
  assert.equal(frontTicket(), "HA-1");
  fake.shared["bakers.detail"] = null;
  assert.equal(frontTicket(), "HA-2");
  fake.shared["flockbook.screen"] = "overview";
  assert.equal(frontTicket(), null);
});

test("a ticket without a run or a wait: Show run, Answer and Cancel run are off; a ready plan can be approved", () => {
  assert.deepEqual(labels(view("HA-1")).slice(0, 7), [
    "Show ticket",
    "Show run (off)",
    "Answer (off)",
    "Change state…",
    "Freeze…",
    "Cancel run… (off)",
    "Copy identifier",
  ]);
  const two = labels(view("HA-2"));
  assert.ok(
    two.includes("Show run") &&
      two.includes("Answer") &&
      two.includes("Approve plan") &&
      two.includes("Cancel run…"),
  );
  assert.deepEqual(labels(view(null)), [
    "Needs you…",
    "Go to ticket…",
    "Asks",
    "Tickets",
    "New ticket…",
  ]);
});

test("cmd-K closes an open ticket switcher and opens the palette; while it is open, cmd-K is the palette's own", () => {
  fake.shared[KEY_SWITCHER] = "sw1";
  togglePalette();
  assert.deepEqual(log.closed, ["sw1"]);
  const id = fake.shared[KEY_PALETTE];
  assert.ok(id);
  togglePalette();
  assert.deepEqual(log.closed, ["sw1"], "the open palette stays");
  assert.equal(fake.shared[KEY_PALETTE], id);
});

test("moving down a long list keeps the selection in view", () => {
  fake.shared["bakers.tickets"] = {
    rows: Array.from({ length: 30 }, (_, i) => row(`HA-${i + 1}`)),
  };
  const v = view(null);
  v.fit = 12; // the rows a measured dialog holds
  v.push("tickets");
  for (let i = 0; i < 20; i++) v.move(1);
  const el = v.render(fakeCx());
  const at = v.items()[v.top().at];
  assert.ok(byId(el, `pal-${at.id}`), "the selected row is drawn");
  assert.equal(byId(el, `pal-${v.items()[0].id}`), null, "the first row scrolled out");
});

test("the state page starts on the first state it can move to, and the arrows skip the current one", () => {
  const v = view("HA-1");
  v.push("state");
  v.render(fakeCx());
  assert.equal(v.items()[v.top().at].label, "Plan");
  v.move(-1);
  v.move(-1);
  assert.equal(
    v.items()[v.top().at].label,
    "Done",
    "up from Plan wraps past Qualification (current)",
  );
});

test("another key command while the palette is open (⌘⇧T to the Tickets) closes it", () => {
  fake.shared[KEY_PALETTE] = "pal9";
  command("overview");
  assert.deepEqual(log.closed, ["pal9"]);
  assert.equal(fake.shared[KEY_PALETTE], null);
});

test("Needs you comes first: a ticket that waits, with its reason; Enter opens its Ask tab, an agent at a dialog its run", () => {
  const v = view(null);
  const first = v.sections()[0];
  assert.equal(first.title, "Needs you");
  assert.deepEqual(
    first.items.map((x) => [x.tag, x.hint]),
    [["HA-2", "Plan ready"]],
  );
  first.items[0].run();
  assert.equal(fake.shared["bakers.detail"].tab, "ask");
  fake.shared["bakers.cli"] = [{ pane: "w1:p1", status: "blocked", cwd: "/x/feat/ha-1" }];
  const agent = view(null)
    .sections()[0]
    .items.find((x) => x.tag === "HA-1");
  assert.equal(agent.hint, "Agent waits for you (herdr CLI)");
});

test("⌘K on a ticket row opens that ticket's actions as a second level; its pages act on it; Esc goes back", () => {
  const v = view("HA-1");
  v.render(fakeCx());
  assert.equal(
    v.items()[v.top().at].tag,
    "HA-2",
    "the palette opens on the first ticket that needs you",
  );
  assert.ok(v.openActions());
  assert.equal(v.top().page, "ticket");
  assert.match(v.sections()[0].title, /^HA-2 · /);
  assert.ok(labels(v).includes("Approve plan"));
  v.push("state");
  assert.match(
    v.sections()[0].title,
    /^HA-2: new state/,
    "a page opened from the actions keeps their ticket",
  );
  v.pop();
  v.pop();
  assert.equal(v.top().page, "root");
  v.top().at = v.items().findIndex((x) => x.id === "t-ticket");
  assert.equal(v.openActions(), false, "an action row has no second level");
});

test("⌘⇧I, ⌘⇧O, ⌘⇧N open the palette on Needs you, the ticket search, a new ticket; Backspace goes to the first page", () => {
  command("pal:needs");
  assert.equal(log.overlays.at(-1)?.props?.page, "needs");
  fake.props = { view: "palette", page: "tickets", overlay: "ov2" };
  const cx = fakeCx();
  cx.focus_handle = () => ({ release() {} });
  const v = new PaletteView(cx);
  assert.deepEqual(
    v.stack.map((p) => p.page),
    ["root", "tickets"],
  );
  assert.ok(v.pop());
  assert.equal(v.top().page, "root");
});
