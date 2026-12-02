// The cmd-K palette (the route ticket.palette) and its opening (ticket/state.js). Copied from
// tests-bakery/palette.test.mjs (plan map M5).
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import {
  fake,
  log,
  reset,
  byId,
  textOf,
  fakeCx,
  world,
  unworld,
  res,
  seedFeed,
  seedChatLog,
  useBakery,
} from "../../fixtures/bakery.ts";

const { props } = await import("herdr");
const { frontTicket, togglePalette, KEY_PALETTE, KEY_SWITCHER } = await import(
  "../../../mods/bakers/ticket/state.js"
);
const { PaletteView } = await import("../../../mods/bakers/ticket/view/palette.js");
// top.js command: the key commands go through dispatch now.
const { dispatch: command } = await import("../../../mods/bakers/shell/state.js");

useBakery();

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
  const v = new PaletteView();
  v.init(props(), cx);
  return v;
};
const labels = (v) =>
  v
    .items()
    .filter((x) => !x.id.startsWith("n-"))
    .map((x) => `${x.label}${x.off ? " (off)" : ""}`);

afterEach(unworld);
beforeEach(() => {
  reset();
  seedFeed("mine", {
    rows: [
      row("HA-1"),
      row("HA-2", { attention: "plan_ready", run: { number: 7, state: "running" } }),
    ],
  });
});

test("the ticket in front: the ticket page's beats the chat's run log; elsewhere none", () => {
  seedChatLog({ identifier: "HA-2" });
  fake.shared["bakery.screen"] = "chat";
  fake.shared["bakers.detail"] = { identifier: "HA-1" };
  assert.equal(frontTicket(), "HA-1");
  fake.shared["bakers.detail"] = null;
  assert.equal(frontTicket(), "HA-2");
  fake.shared["bakery.screen"] = "overview";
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
  seedFeed("mine", {
    rows: Array.from({ length: 30 }, (_, i) => row(`HA-${i + 1}`)),
  });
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
  const v = new PaletteView();
  v.init(props(), cx);
  assert.deepEqual(
    v.stack.map((p) => p.page),
    ["root", "tickets"],
  );
  assert.ok(v.pop());
  assert.equal(v.top().page, "root");
});

// --- what the palette does to a ticket, and how the keyboard drives it ---

const ok = (stdout = "{}") => ({ code: 0, stdout, stderr: "" });
// The bakers CLI as the palette's writes call it: the tools asked for, in order.
const bakers = (answer = () => ok()) => {
  const calls = [];
  fake.exec = (cmd, args) => {
    if (cmd !== "bakers" || args[0] !== "tools") return ok("[]");
    const data = JSON.parse(args[args.indexOf("--data") + 1]);
    calls.push([args[1].replace("bakers_", ""), data]);
    return answer(args[1], data);
  };
  return calls;
};
const item = (v, id) => {
  const it = v.items().find((x) => x.id === id);
  assert.ok(it, `${id} is on the page`);
  return it;
};
const keyDown = (v, key, modifiers = {}) => {
  const cx = fakeCx();
  let stopped = false;
  cx.stop_propagation = () => {
    stopped = true;
  };
  v.render(cx)._h.on_key_down({ key, modifiers }, cx);
  return { stopped, cx };
};

test("Change state: choosing a state moves the ticket there and says so; the current state cannot be chosen", async () => {
  const calls = bakers();
  const v = view("HA-1");
  v.push("state");
  assert.equal(item(v, "s-qualification").off, "current");
  await item(v, "s-working").run();
  assert.deepEqual(calls[0], ["ticket_transition", { ticket: "HA-1", state: "working" }]);
  assert.deepEqual([log.notify[0].title, log.notify[0].level], ["HA-1 → working", "success"]);
});

test("Approve plan moves the ticket to working", async () => {
  const calls = bakers();
  const v = view("HA-2");
  await item(v, "t-approve").run();
  assert.deepEqual(calls[0], ["ticket_transition", { ticket: "HA-2", state: "working" }]);
  assert.equal(log.notify[0].title, "HA-2: plan approved");
});

test("a write that fails shows the CLI's message as an error notification", async () => {
  bakers(() => ({
    code: 1,
    stdout: "",
    stderr: JSON.stringify({ error: { message: "not allowed" } }),
  }));
  const v = view("HA-1");
  v.push("state");
  await item(v, "s-done").run();
  assert.deepEqual(
    [log.notify[0].title, log.notify[0].body, log.notify[0].level],
    ["Failed: HA-1 → done", "not allowed", "error"],
  );
});

test("Freeze asks first and freezes; a frozen ticket offers Unfreeze at once", async () => {
  const calls = bakers();
  const v = view("HA-2");
  assert.equal(item(v, "t-freeze").hint, "cancels its run");
  v.push("freeze");
  assert.equal(item(v, "f-go").hint, "Its run is cancelled");
  await item(v, "f-go").run();
  // A view polls ticket_search in the background, so only the writes are compared.
  const writes = () => calls.filter((c) => c[0] === "ticket_update");
  assert.deepEqual(writes()[0], ["ticket_update", { ticket: "HA-2", frozen: true }]);
  assert.equal(log.notify[0].title, "HA-2 frozen");
  seedFeed("mine", { rows: [row("HA-1", { frozen: true })] });
  const frozen = view("HA-1");
  assert.equal(item(frozen, "t-freeze").label, "Unfreeze");
  await item(frozen, "t-freeze").run();
  assert.deepEqual(writes()[1], ["ticket_update", { ticket: "HA-1", frozen: false }]);
});

test("Cancel run needs a reason before it can be chosen, then sends it", async () => {
  const calls = bakers();
  const v = view("HA-2");
  v.push("cancel");
  assert.equal(item(v, "c-go").off, "Type a reason");
  v.top().input.set_value("  wrong branch ");
  assert.equal(item(v, "c-go").off, null);
  await item(v, "c-go").run();
  assert.deepEqual(calls[0], ["run_cancel", { ticket: "HA-2", reason: "wrong branch" }]);
  assert.equal(log.notify[0].title, "HA-2: run cancelled");
});

test("New ticket: a title is needed; it is created in the shown ticket's project and then opened", async () => {
  const calls = bakers(() => ok(JSON.stringify({ identifier: "HA-9" })));
  const v = view("HA-1");
  v.push("new");
  assert.equal(item(v, "n-go").label, "Create in herdr-app");
  assert.equal(item(v, "n-go").off, "Type a title");
  v.top().input.set_value("Fix the thing");
  assert.equal(item(v, "n-go").off, null);
  item(v, "n-go").run();
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(calls[0], [
    "ticket_create",
    { title: "Fix the thing", workflow: "bb_work", project: "p1" },
  ]);
  assert.equal(fake.shared["bakers.detail"].identifier, "HA-9", "the new ticket opens");
  assert.equal(log.notify[0].title, "New ticket: Fix the thing");
});

test("New ticket with no project known says to open one of its tickets first; the Tickets filter's project counts", () => {
  const v = view(null);
  v.push("new");
  assert.equal(item(v, "n-go").label, "Create");
  assert.match(item(v, "n-go").off, /No project known/);
  fake.shared["bakery.tickets.project"] = "p1";
  assert.equal(item(v, "n-go").label, "Create in herdr-app");
  fake.shared["bakery.tickets.project"] = "p-unseen";
  assert.equal(item(v, "n-go").label, "Create in this project");
});

test("the ticket search lists tickets matching what is typed, those that wait first; Enter opens one", () => {
  const v = view(null);
  v.push("tickets");
  assert.deepEqual(
    v.items().map((x) => x.tag),
    ["HA-2", "HA-1"],
  );
  v.top().input.set_value("title ha-2");
  assert.deepEqual(
    v.items().map((x) => x.tag),
    ["HA-2"],
  );
  v.items()[0].run();
  assert.equal(fake.shared["bakers.detail"].identifier, "HA-2");
});

test("typing on the first page adds the matching tickets under Tickets and hides sections with no match", () => {
  const v = view("HA-1");
  v.top().input.set_value("ha-1");
  const secs = v.sections();
  assert.deepEqual(
    secs.map((s) => s.title),
    ["HA-1 · Title HA-1", "Tickets"],
  );
  assert.deepEqual(
    secs[1].items.map((x) => x.tag),
    ["HA-1"],
  );
});

test("Needs you page: its heading counts what waits (0 when nothing does); the ticket search says when nothing matches", () => {
  seedFeed("mine", { rows: [row("HA-1")] });
  const v = view(null);
  v.push("needs");
  assert.match(textOf(v.render(fakeCx())), /Needs you · 0/);
  v.push("tickets");
  v.top().input.set_value("zzz");
  assert.match(textOf(v.render(fakeCx())), /Nothing matches/);
});

test("copy and web actions: identifier and branch to the clipboard, Open in bakers opens the ticket's url", async () => {
  const v = view("HA-1");
  const copied = [];
  const cx = { write_to_clipboard: (s) => copied.push(s) };
  item(v, "t-copy").run(cx);
  item(v, "t-branch").run(cx);
  assert.deepEqual(copied, ["HA-1", "feat/ha-1"]);
  const seen = world(() => ({
    data: [
      res("bb_ticket--bb_ticket", "u1", { identifier: "HA-1", url: "https://bakers.example/HA-1" }),
    ],
  }));
  await item(v, "t-web").run();
  assert.deepEqual(log.exec.at(-1).slice(0, 2), ["open", ["https://bakers.example/HA-1"]]);
  assert.ok(
    seen[0].url.includes("/jsonapi/bb_ticket/bb_ticket?") && seen[0].url.includes("value]=HA-1"),
  );
  assert.equal(log.exec.filter(([, a]) => a[0] === "tools").length, 0, "read through JSON:API");
});

test("keys: Down and Up move over what can run, Enter runs the row and closes, Esc closes", () => {
  const v = view("HA-1");
  v.render(fakeCx());
  const first = v.top().at;
  assert.equal(keyDown(v, "down").stopped, true);
  assert.notEqual(v.top().at, first);
  keyDown(v, "up");
  assert.equal(v.top().at, first);
  assert.equal(keyDown(v, "x").stopped, false, "other keys go to the field");
  keyDown(v, "enter"); // the Needs you row HA-2: opens its Ask tab
  assert.equal(fake.shared["bakers.detail"].tab, "ask");
  assert.deepEqual(log.closed, ["ov1"]);
  assert.equal(v.closed, true);
  keyDown(v, "escape");
  assert.deepEqual(log.closed, ["ov1"], "closed once");
});

test("Enter on a row that opens a page goes there; Backspace in an empty field goes back, not in a typed one", () => {
  const v = view("HA-1");
  v.top().at = v.items().findIndex((x) => x.id === "g-needs");
  keyDown(v, "enter");
  assert.equal(v.top().page, "needs");
  assert.deepEqual(log.closed, [], "a page keeps the palette open");
  v.top().input.set_value("x");
  assert.equal(keyDown(v, "backspace").stopped, false);
  assert.equal(v.top().page, "needs");
  v.top().input.set_value("");
  assert.equal(keyDown(v, "backspace").stopped, true);
  assert.equal(v.top().page, "root");
});

test("cmd-K in the palette opens the selected ticket's actions; on an action row it does nothing", () => {
  const v = view("HA-1");
  v.render(fakeCx());
  assert.equal(keyDown(v, "k", { platform: true }).stopped, true);
  assert.equal(v.top().page, "ticket");
  v.render(fakeCx());
  v.top().at = 0; // Show ticket: an action
  assert.equal(keyDown(v, "k", { platform: true }).stopped, false);
  assert.equal(v.top().page, "ticket");
});

test("clicking a row chooses it", () => {
  const v = view("HA-1");
  const el = v.render(fakeCx());
  const cx = fakeCx();
  byId(el, "pal-g-needs")._h.on_click({}, cx);
  assert.equal(v.top().page, "needs");
  assert.ok(cx.notified >= 1);
});

test("an off row cannot be chosen: Enter on it does nothing", () => {
  const v = view("HA-1");
  v.push("cancel");
  v.render(fakeCx());
  assert.equal(v.items()[v.top().at].off, "Type a reason");
  keyDown(v, "enter");
  assert.deepEqual(log.closed, []);
  assert.equal(v.closed, false);
});

test("closing the dialog forgets it in the shared state and gives the keyboard back", () => {
  fake.shared[KEY_PALETTE] = "ov1";
  let released = 0;
  fake.props = { view: "palette", ticket: null, overlay: "ov1" };
  const cx = fakeCx();
  cx.focus_handle = () => ({ release: () => released++ });
  const v = new PaletteView();
  v.init(props(), cx);
  v.close();
  assert.equal(fake.shared[KEY_PALETTE], null);
  assert.equal(released, 1);
});
