// The ticket page: the head over it (identifier, title, properties line, Ticket | Run | Ask and when the page
// goes away) and the Ticket screen (next step, outcome, acceptance criteria, problems, description).
// Copied from tests-bakery/ticket-page.test.mjs (plan map M5): the head is the route ticket.head, the Ticket
// screen the route ticket.page.
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import {
  fake,
  log,
  reset,
  fakeCx,
  byId,
  textOf,
  agent,
  space,
  world,
  unworld,
  res,
  seedFeed,
  seedChatLog,
  seedDoc,
  docOf,
  useBakery,
} from "../../fixtures/bakery.ts";

const { props } = await import("herdr");
const { TicketHead } = await import("../../../mods/bakers/ticket/view/head.js");
const { TicketView } = await import("../../../mods/bakers/ticket/view/page.js");

useBakery();

const ok = (stdout = "") => ({ code: 0, stdout, stderr: "" });
const realNow = Date.now;
let clock = 0;
beforeEach(() => {
  reset();
  clock = 0;
  Date.now = () => realNow() + clock;
});
afterEach(() => {
  Date.now = realNow;
  unworld();
});

const row = (extra = {}) => ({
  identifier: "APP-1",
  uuid: "u1",
  title: "Fix the login",
  state: "working",
  type: "Bug",
  project: { id: "pr1", name: "App" },
  labels: [],
  frozen: false,
  changed: Date.now() - 5 * 60000,
  assignee: "Ann",
  branch: "feat/login",
  attention: null,
  run: null,
  ...extra,
});
const setRows = (...rs) => seedFeed("mine", { at: Date.now(), rows: rs, error: null });
const open = (tab = "ticket", id = "APP-1") => {
  fake.shared["bakers.detail"] = { identifier: id, project: "pr1", tab, at: 1 };
  fake.shared["bakers.ticket.open"] = id;
};
const cxOf = () => {
  const cx = fakeCx();
  cx.write_to_clipboard = (t) => (cx.clip = t);
  return cx;
};
const doc = (id, d) =>
  seedDoc({
    ...(docOf() ?? {}),
    [id]: d,
  });
const head = (cx = cxOf()) => {
  const h = new TicketHead();
  h.init(props(), cx);
  return { h, cx, tick: () => cx.timers[0].f(cx), view: () => h.render(cx) };
};

// --- the head ---

test("without an open ticket the head is empty", () => {
  setRows(row());
  assert.equal(textOf(head().view()), "");
});

test("the head shows the identifier, project and title, with the state and properties line under it", () => {
  setRows(row({ run: { state: "running" } }));
  open();
  const v = head().view();
  assert.match(textOf(v), /APP-1 · App Fix the login/);
  assert.equal(textOf(byId(v, "tp-state")), "working");
  assert.equal(textOf(byId(v, "tp-type")), "Bug");
  assert.equal(textOf(byId(v, "tp-assignee")), "Ann");
  assert.equal(textOf(byId(v, "tp-changed")), "5m");
  assert.equal(byId(v, "tp-state")._a.tooltip, "State");
  assert.equal(byId(v, "tp-changed")._a.tooltip, "Last changed");
  assert.equal(textOf(byId(v, "tp-branch")), "feat/login");
  assert.equal(
    byId(v, "tp-dot-1") !== null && byId(v, "tp-dot-2") !== null && byId(v, "tp-dot-3") !== null,
    true,
  );
});

test("the loaded ticket fills in the recipe, assignee and type the list row does not know, and a long branch is cut in the middle", () => {
  setRows(row({ assignee: null, type: null, branch: `feature/${"x".repeat(50)}` }));
  open();
  doc("APP-1", {
    at: Date.now(),
    ticket: { type: "Task", recipe: "superpowers", assignee: { name: "Bo" } },
  });
  const v = head().view();
  assert.equal(textOf(byId(v, "tp-type")), "Task");
  assert.equal(textOf(byId(v, "tp-recipe")), "superpowers");
  assert.equal(textOf(byId(v, "tp-assignee")), "Bo");
  const b = textOf(byId(v, "tp-branch"));
  assert.equal(b.length, 37);
  assert.match(b, /^feature\/x{16}…x{12}$/);
});

test("clicking the branch copies it, and its tooltip says Copied for two seconds", () => {
  setRows(row());
  open();
  const { h, cx } = head();
  assert.equal(byId(h.render(cx), "tp-branch")._a.tooltip, "Branch feat/login · click to copy");
  byId(h.render(cx), "tp-branch")._h.on_click({}, cx);
  assert.equal(cx.clip, "feat/login");
  assert.equal(cx.notified, 1);
  assert.equal(byId(h.render(cx), "tp-branch")._a.tooltip, "Copied");
  clock = 3000;
  assert.match(byId(h.render(cx), "tp-branch")._a.tooltip, /^Branch/);
});

test("a ticket the list has not loaded shows from what the page was opened with", () => {
  open("ticket", "NEW-9");
  const v = head().view();
  assert.match(textOf(v), /^NEW-9 Ticket/);
  assert.equal(byId(v, "tp-state"), null);
});

test("Run is greyed out without a run and Ask without a waiting ticket, each with a tooltip saying why", () => {
  setRows(row());
  open();
  const v = head().view();
  assert.equal(byId(v, "detail-run")._h.on_click, undefined);
  assert.equal(byId(v, "detail-ask")._h.on_click, undefined);
  assert.equal(byId(v, "detail-run")._a.tooltip, "No run right now");
  assert.equal(byId(v, "detail-ask")._a.tooltip, "Nothing waits in App");
  assert.equal(byId(v, "detail-ticket")._a.tooltip, "The ticket in short");
});

test("with a run and something waiting, Run and Ask open, Ask shows how many wait, and a click opens that tab", () => {
  setRows(
    row({ run: { state: "running" }, attention: "question" }),
    row({ identifier: "APP-2", uuid: "u2", attention: "review" }),
  );
  open();
  const { h, cx } = head();
  const v = h.render(cx);
  assert.equal(textOf(byId(v, "detail-ask")), "Ask 2");
  assert.equal(byId(v, "detail-ask")._a.tooltip, "2 waiting in App");
  assert.equal(byId(v, "detail-run")._a.tooltip, "The run's chat");
  byId(v, "detail-ask")._h.on_click({}, cx);
  assert.equal(fake.shared["bakers.detail"].tab, "ask");
  assert.ok(log.run.some(([n, a]) => n === "layout.select" && a.child === "asks"));
});

test("the head's timer reads the ticket, then leaves the page once another screen shows", () => {
  const { tick, cx } = head();
  open();
  fake.exec = () => ok("{}");
  fake.shared["bakery.screen"] = "ticket";
  tick();
  assert.equal(docOf()["APP-1"].loading > 0, true);
  assert.equal(cx.notified, 1);
  fake.shared["bakery.screen"] = "overview";
  tick();
  assert.equal(fake.shared["bakers.detail"], null);
  assert.ok(log.run.some(([n, a]) => n === "layout.hide" && a.id === "ticket-head"));
});

// --- when the page goes away ---

const stays = (screen, tab) => {
  open(tab);
  fake.shared["bakery.screen"] = screen;
  const { h } = head();
  h.heal();
  clock = 2000;
  h.heal();
  return Boolean(fake.shared["bakers.detail"]);
};

test("the page stays on its Ticket screen, on the Run tab's chat or terminal, and on the Ask tab's Asks screen", () => {
  assert.equal(stays("ticket", "ticket"), true);
  assert.equal(stays("asks", "ask"), true);
  assert.equal(stays("tab", "run"), true);
});

test("the page goes when the Asks screen shows on another tab, or a screen that is none of its own", () => {
  assert.equal(stays("asks", "ticket"), false);
  assert.equal(stays("overview", "ticket"), false);
  assert.equal(stays("tab", "ticket"), false);
});

test("the page waits 1.5 seconds after a switch to the chat before it checks which run the chat shows", () => {
  open("ticket");
  fake.shared["bakery.screen"] = "chat";
  const { h } = head();
  h.heal();
  assert.ok(fake.shared["bakers.detail"]);
  clock = 2000;
  h.heal();
  assert.equal(fake.shared["bakers.detail"], null);
});

test("on the Run tab the page stays while the chat shows this ticket's run log and goes for another's", () => {
  open("run");
  fake.shared["bakery.screen"] = "chat";
  seedChatLog({ identifier: "APP-1" });
  const { h } = head();
  h.heal();
  clock = 2000;
  h.heal();
  assert.ok(fake.shared["bakers.detail"]);
  seedChatLog({ identifier: "APP-2" });
  h.heal();
  assert.equal(fake.shared["bakers.detail"], null);
});

test("on the Run tab the page goes when the chat moved to an agent of another ticket, and stays for its own", () => {
  fake.agents = [agent("t1", "working", { tab: "tb1" })];
  fake.spaces = [
    space("sp1", {
      tabs: [
        {
          id: "tb1",
          index: 1,
          name: "run",
          named: true,
          active: true,
          panes: 1,
        },
      ],
    }),
  ];
  fake.terminals = [{ address: "t1", labels: { "bakers.ticket": "APP-1" } }];
  open("run");
  fake.shared["bakery.screen"] = "chat";
  const { h } = head();
  h.heal();
  clock = 2000;
  h.heal();
  assert.ok(fake.shared["bakers.detail"]);
  fake.terminals = [{ address: "t1", labels: { "bakers.ticket": "APP-2" } }];
  h.heal();
  assert.equal(fake.shared["bakers.detail"], null);
});

test("without an open page the head does not check anything", () => {
  const { h } = head();
  h.heal();
  assert.equal(log.run.length, 0);
});

test("the head tracks the pane's width, rendering again only when it changed", () => {
  const { h, cx } = head();
  const v = h.render(cx);
  v._h.on_size_change({ width: 900.4 }, cx);
  assert.equal(cx.notified, 0);
  v._h.on_size_change({ width: 700 }, cx);
  assert.equal(cx.notified, 1);
  assert.equal(h.width, 700);
});

// --- the Ticket screen ---

const view = () => {
  const cx = cxOf();
  const v = new TicketView();
  v.init(props(), cx);
  return { v, cx, page: () => v.render(cx) };
};
const SUMMARY =
  "### Outcome\nLogin works again.\n\n### Problems\nThe retry is flaky.\n\n### Next action\nMerge `APP-1`.\n";
const QUAL =
  "### Acceptance\n- **AC-1** As a user, I want to log in with my email, so that I get in.\n- **AC-2** As a user, I want a clear error, so that I know why.\n";

test("without an open ticket the page says to open one", () => {
  assert.equal(textOf(view().page()), "Open a ticket from Tickets or the sidebar.");
});

// bakers as the page reads it: the ticket and its comments through JSON:API, the newest comments of a type first.
const comment = (id, type, created, body) =>
  res("bb_comment--bb_comment", id, { bb_comment_type: type, created, body });
const reading = (comments = []) =>
  world((u) =>
    u.includes("/bb_comment/")
      ? { data: comments.filter((c) => u.includes(`value][]=${c.attributes.bb_comment_type}`)) }
      : {
          data: [
            res("bb_ticket--bb_ticket", "u1", {
              identifier: "APP-1",
              description: "Long text",
              url: "https://b/t/1",
            }),
          ],
        },
  );

test("the page reads the ticket after 50 ms and again every 3 seconds, showing Reading the ticket meanwhile", async () => {
  setRows(row());
  open();
  const seen = reading([
    comment("c1", "summary", "2026-12-01T09:00:00Z", SUMMARY),
    comment("c2", "qualification", "2026-12-01T09:30:00Z", QUAL),
    comment("c3", "summary", "2026-12-01T10:00:00Z", "### Outcome\nNewer."),
  ]);
  const { page, cx } = view();
  assert.deepEqual(
    cx.timers.map((t) => [t.ms, Boolean(t.once)]),
    [
      [50, true],
      [3000, false],
    ],
  );
  assert.match(textOf(page()), /Reading the ticket…/);
  cx.timers[0].f(cx);
  assert.match(textOf(page()), /Reading the ticket…/);
  await cx.settle();
  const d = docOf()["APP-1"];
  assert.equal(d.summary.body, "### Outcome\nNewer.");
  assert.equal(d.qualification.type, "qualification");
  assert.equal(d.ticket.url, "https://b/t/1");
  assert.deepEqual(seen.map((s) => /\/jsonapi\/(\w+)\//.exec(s.url)[1]).sort(), [
    "bb_comment",
    "bb_comment",
    "bb_ticket",
  ]);
  assert.ok(seen.every((s) => s.headers.Authorization === "Bearer tk"));
  assert.ok(
    seen
      .filter((s) => s.url.includes("/bb_comment/"))
      .every((s) => s.url.includes("page[limit]=10")),
  );
  assert.equal(log.exec.filter(([, a]) => a[0] === "tools").length, 0, "no bakers tools process");
  const n = seen.length;
  cx.timers[1].f(cx);
  assert.equal(seen.length, n);
});

test("two summaries with the same timestamp: the page shows the one with the higher id", async () => {
  setRows(row());
  open();
  // the numeric id (drupal_internal__id) breaks the tie: 10 is newer than 9, whatever the order served
  const tied = (/** @type {string} */ id, /** @type {number} */ n) =>
    comment(id, "summary", "2026-12-01T09:00:00Z", String(n));
  const a = tied("uuid-b", 10);
  const b = tied("uuid-a", 9);
  a.attributes.drupal_internal__id = 10;
  b.attributes.drupal_internal__id = 9;
  reading([a, b]);
  const { cx } = view();
  cx.timers[0].f(cx);
  await cx.settle();
  assert.equal(docOf()["APP-1"].summary.body, "10");
});

test("a ticket that cannot be read shows why", async () => {
  setRows(row());
  open();
  world(() => ({}));
  fake.exec = () => ({ code: 1, stdout: "", stderr: "bakers is down" });
  const { page, cx } = view();
  cx.timers[0].f(cx);
  await cx.settle();
  assert.match(textOf(page()), /Could not read the ticket: bakers is down/);
});

test("a ticket that is gone shows the message the tool gave", async () => {
  setRows(row());
  open();
  world(() => ({ data: [] }));
  const { page, cx } = view();
  cx.timers[0].f(cx);
  await cx.settle();
  assert.match(
    textOf(page()),
    /Could not read the ticket: Invalid input: Ticket APP-1 does not exist or is not readable\./,
  );
});

test("a load under way is not started again, a stale one is, and a fresh result is kept for 30 seconds", async () => {
  setRows(row());
  open();
  const seen = reading([comment("c1", "summary", "2026-12-01T09:00:00Z", "s")]);
  const { cx } = view();
  doc("APP-1", { loading: Date.now() });
  cx.timers[0].f(cx);
  assert.equal(seen.length, 0);
  doc("APP-1", { loading: Date.now() - 25000 });
  cx.timers[0].f(cx);
  await cx.settle();
  assert.equal(seen.length, 3, "the ticket and the two comment types");
  cx.timers[1].f(cx);
  assert.equal(seen.length, 3);
  clock = 31000;
  cx.timers[1].f(cx);
  await cx.settle();
  assert.equal(seen.length, 6);
});

test("the page leads with the outcome, the criteria, the problems and the next step from bakers' own summary", () => {
  setRows(row({ run: { state: "running" } }));
  open();
  doc("APP-1", {
    at: Date.now(),
    ticket: { description: "Desc", url: "https://b/t/1" },
    summary: { body: SUMMARY },
    qualification: { body: QUAL },
  });
  const text = textOf(view().page());
  assert.match(text, /NEXT STEP The agent is working on it\. Merge APP-1\. Open run/);
  assert.match(text, /OUTCOME Login works again\./);
  assert.match(text, /ACCEPTANCE CRITERIA 2/);
  assert.match(text, /AC-1 Log in with my email/);
  assert.match(text, /PROBLEMS The retry is flaky\./);
  assert.match(text, /▸ DESCRIPTION/);
  assert.doesNotMatch(text, /DESCRIPTION Desc/);
});

test("problems that say None are left out, and the criteria come from the summary when there is no qualification", () => {
  setRows(row());
  open();
  doc("APP-1", {
    at: Date.now(),
    summary: {
      body: "### Outcome\nDone.\n\n### Problems\nNone.\n\n### Acceptance\n- **AC-1** Plain criterion.\n",
    },
  });
  const text = textOf(view().page());
  assert.doesNotMatch(text, /PROBLEMS/);
  assert.match(text, /AC-1 Plain criterion/);
  assert.equal(byIdText(view().page(), "tk-ac-AC-1"), "AC-1 Plain criterion ▸");
});
const byIdText = (el, id) => textOf(byId(el, id));

test("a criterion's click shows it whole and a second click folds it again", () => {
  setRows(row());
  open();
  doc("APP-1", { at: Date.now(), qualification: { body: QUAL } });
  const { v, page, cx } = view();
  assert.doesNotMatch(textOf(page()), /so that I get in/);
  byId(page(), "tk-ac-AC-1")._h.on_click({}, cx);
  assert.match(textOf(page()), /so that I get in/);
  assert.equal(cx.notified, 1);
  byId(page(), "tk-ac-AC-1")._h.on_click({}, cx);
  assert.doesNotMatch(textOf(page()), /so that I get in/);
  assert.equal(v.acOpen.size, 0);
});

test("the description is shown while there is no summary, folded when there is one, and the toggle flips it", () => {
  setRows(row());
  open();
  doc("APP-1", {
    at: Date.now(),
    ticket: { description: "The full description" },
  });
  const { page, cx } = view();
  assert.match(textOf(page()), /▾ DESCRIPTION The full description/);
  byId(page(), "tk-desc-toggle")._h.on_click({}, cx);
  assert.doesNotMatch(textOf(page()), /The full description/);
  doc("APP-1", {
    at: Date.now(),
    ticket: { description: "The full description" },
    summary: { body: SUMMARY },
  });
  const other = view();
  assert.match(textOf(other.page()), /▸ DESCRIPTION/);
  assert.doesNotMatch(textOf(other.page()), /The full description/);
  byId(other.page(), "tk-desc-toggle")._h.on_click({}, other.cx);
  assert.match(textOf(other.page()), /The full description/);
});

test("Open in bakers opens the ticket's address", () => {
  setRows(row());
  open();
  doc("APP-1", { at: Date.now(), ticket: { url: "https://b/t/1" } });
  fake.exec = () => ok();
  byId(view().page(), "tk-web")._h.on_click();
  assert.deepEqual(log.exec.at(-1).slice(0, 2), ["open", ["https://b/t/1"]]);
  assert.equal(textOf(byId(view().page(), "tk-web")), "Open in bakers…");
  fake.exec = () => Promise.reject(new Error("x"));
  byId(view().page(), "tk-web")._h.on_click();
});

const stepOf = (extra) => {
  setRows(row(extra));
  open();
  doc("APP-1", { at: Date.now() });
  return textOf(view().page());
};

test("the next step says what the ticket waits for: an agent's dialog, a question, a plan, a review, a run in progress", () => {
  fake.terminals = [
    {
      state: "live",
      address: "t1",
      status: "blocked",
      labels: { "bakers.ticket": "APP-1" },
    },
  ];
  assert.match(stepOf({}), /The agent asks you something\. Answer/);
  fake.terminals = [];
  fake.shared["bakers.cli"] = [{ pane: "p1", status: "blocked", cwd: "/w/feat/login" }];
  assert.match(stepOf({}), /The agent asks you something in the herdr CLI\. Answer/);
  fake.shared["bakers.cli"] = [];
  assert.match(stepOf({ attention: "question" }), /The ticket asks you a question\. Answer/);
  assert.match(stepOf({ attention: "plan_ready" }), /A plan waits for your approval\. Review plan/);
  assert.match(stepOf({ attention: "review" }), /The ticket is ready for your review\. Review/);
  assert.match(stepOf({ run: { state: "running" } }), /The agent is working on it\. Open run/);
  assert.doesNotMatch(stepOf({}), /NEXT STEP/);
});

test("the next step button opens the tab for it: Ask for a question, Run for a run", () => {
  setRows(row({ attention: "plan_ready" }));
  open();
  doc("APP-1", { at: Date.now() });
  textOf(view().page());
  byId(view().page(), "tk-next")._h.on_click();
  assert.equal(fake.shared["bakers.detail"].tab, "ask");
  setRows(row({ run: { state: "running" } }));
  fake.terminals = [
    {
      state: "live",
      address: "t1",
      status: "working",
      labels: { "bakers.ticket": "APP-1" },
    },
  ];
  fake.agents = [agent("t1", "working")];
  byId(view().page(), "tk-next")._h.on_click();
  assert.equal(fake.shared["bakers.detail"].tab, "run");
});

test("the summary's own next action shows even when the ticket waits for nothing, without a button", () => {
  setRows(row());
  open();
  doc("APP-1", {
    at: Date.now(),
    summary: { body: "### Next action\nWait for CI.\n" },
  });
  const p = view().page();
  assert.match(textOf(p), /NEXT STEP Wait for CI\./);
  assert.equal(byId(p, "tk-next"), null);
});

test("the page keeps the reading column no wider than the pane, and renders again on a resize", () => {
  setRows(row());
  open();
  const { v, page, cx } = view();
  page()._h.on_size_change({ width: 300 }, cx);
  assert.equal(v.width, 300);
  assert.equal(cx.notified, 1);
  fake.settings = { zoom: 2 };
  assert.ok(page());
  fake.settings = { zoom: 1 };
});
