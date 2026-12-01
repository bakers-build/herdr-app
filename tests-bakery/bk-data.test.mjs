// The bakers tickets: what one load asks the bakers API and CLI and the rows it makes, how the rows are ranked and
// worded (light, why, run line), and what opening a ticket or its run does.
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { fake, log, reset } from "./stub/herdr.mjs";
import { fakeCx } from "./fake-cx.mjs";
import { agent, space } from "./fixtures.mjs";
import * as api from "../mods/bakery/bk/api.js";
import * as d from "../mods/bakery/bk/data.js";

const realFetch = globalThis.fetch;
const ok = (stdout = "") => ({ code: 0, stdout, stderr: "" });
const json = (body) => ({ ok: true, status: 200, json: async () => body });
const decoded = (u) => decodeURIComponent(u.replace(/\+/g, " "));
const doc = (data, extra = {}) => ({ data, ...extra });
const ticket = (n, extra = {}) => ({
  id: `u${n}`,
  type: "bb_ticket--bb_ticket",
  attributes: {
    identifier: `APP-${n}`,
    title: `Ticket ${n}`,
    state: "working",
    frozen: false,
    changed: 1000 * n,
    ...extra.attributes,
  },
  relationships: {
    project_id: { data: { id: "pr1", type: "bb_project--bb_project" } },
    labels: { data: [{ id: "l1", type: "bb_label--bb_label" }] },
    ...extra.relationships,
  },
});
const included = [
  {
    id: "pr1",
    type: "bb_project--bb_project",
    attributes: { name: "App", key: "APP" },
  },
  { id: "l1", type: "bb_label--bb_label", attributes: { name: "Bug" } },
];

/** @type {{ urls: string[] }} */
let seen;
// A bakers world: the JSON:API answers the tickets (the attention is one of their attributes) and runs; the CLI only
// the herdr agents and the token. A `bakers tools` process would fail the test.
function world({ tickets, runs = [], comments = {}, noMe = false } = {}) {
  seen = { urls: [] };
  fake.exec = (cmd, args) => {
    if (cmd === "bakers" && args[0] === "auth")
      return ok(JSON.stringify({ base_url: "https://b.test", token: "tk" }));
    if (cmd === "herdr" && args[0] === "agent")
      return ok(
        JSON.stringify({
          result: {
            agents: [
              { pane_id: "p1", agent_status: "blocked", cwd: "/w/feat/x" },
              { pane_id: "p2", agent_status: "idle" },
            ],
          },
        }),
      );
    return { code: 1, stdout: "", stderr: "unexpected" };
  };
  globalThis.fetch = async (url) => {
    const u = decoded(String(url));
    seen.urls.push(u);
    if (/\/jsonapi$/.test(u))
      return noMe ? json({ meta: {} }) : json({ meta: { links: { me: { meta: { id: "me1" } } } } });
    if (u.includes("/bb_run/")) return json(doc(runs));
    if (u.includes("/bb_comment/"))
      return json(
        doc(
          Object.values(comments)
            .flat()
            .map((c) => ({
              id: c.id,
              type: "bb_comment--bb_comment",
              attributes: { bb_comment_type: c.type, body: c.body, created: c.created },
            })),
        ),
      );
    return json(
      doc(
        tickets ?? [
          ticket(1),
          ticket(2, {
            attributes: { frozen: true, changed: "2026-12-01T10:00:00Z", attention: "question" },
          }),
        ],
        { included },
      ),
    );
  };
}
const toolRuns = () => log.exec.filter(([c, a]) => c === "bakers" && a[0] === "tools");
beforeEach(() => {
  reset();
  api._resetForTests();
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

// --- load ---

test("one load of my tickets asks JSON:API for the open tickets on my conductors and the open runs on them, and no bakers tool", async () => {
  world({
    runs: [
      {
        id: "r1",
        type: "bb_run--bb_run",
        attributes: {
          state: "running",
          agent: "claude",
          started_at: "2026-12-01T09:00:00Z",
          drupal_internal__id: 12,
        },
        relationships: {
          ticket_id: { data: { id: "u2", type: "bb_ticket--bb_ticket" } },
        },
      },
    ],
  });
  await d.load();
  assert.equal(toolRuns().length, 0);
  const t = seen.urls.find((u) => u.includes("/bb_ticket/"));
  assert.ok(
    t.includes("filter[f0][condition][path]=closed") &&
      t.includes("filter[f0][condition][value]=0") &&
      t.includes("filter[f1][condition][path]=conductor_id.owner_user_id.id") &&
      t.includes("filter[f1][condition][value]=me1"),
  );
  assert.ok(t.includes("sort=-changed") && t.includes("include=project_id,labels,ticket_type"));
  assert.ok(t.includes("attention"), "the attention is read with the ticket");
  const r = seen.urls.find((u) => u.includes("/bb_run/"));
  assert.ok(
    r.includes("filter[f0][condition][path]=ticket_id.conductor_id.owner_user_id.id") &&
      r.includes("filter[f0][condition][value]=me1") &&
      r.includes("filter[f1][condition][path]=closed") &&
      r.includes("filter[f1][condition][value]=0") &&
      !r.includes("identifier"),
  );
  const data = d.data();
  assert.equal(data.scope, "mine");
  assert.equal(data.error, null);
  assert.deepEqual(data.me, { uuid: "me1" });
  const [a, b] = data.rows;
  assert.deepEqual(a, {
    identifier: "APP-1",
    uuid: "u1",
    title: "Ticket 1",
    state: "working",
    type: null,
    project: { id: "pr1", name: "App" },
    labels: ["Bug"],
    frozen: false,
    changed: 1000 * 1000,
    assignee: null,
    branch: null,
    attention: null,
    run: null,
    terminal: null,
  });
  assert.equal(b.attention, "question");
  assert.equal(b.frozen, true);
  assert.equal(b.changed, Date.parse("2026-12-01T10:00:00Z"));
  assert.deepEqual(b.run, {
    number: 12,
    state: "running",
    started: Date.parse("2026-12-01T09:00:00Z"),
    agent: "claude",
  });
});

test("a load of my tickets with none found shows none and reads no runs", async () => {
  world({ tickets: [] });
  await d.load();
  assert.deepEqual(d.data().rows, []);
  assert.equal(seen.urls.filter((u) => u.includes("/bb_run/")).length, 0);
});

test("no tickets with a failing runs endpoint is an empty list, not an error", async () => {
  world({ tickets: [] });
  const fetchOk = globalThis.fetch;
  globalThis.fetch = async (url) =>
    decoded(String(url)).includes("/bb_run/")
      ? { ok: false, status: 500, json: async () => ({ errors: [{ detail: "runs are down" }] }) }
      : fetchOk(url);
  await d.load();
  assert.deepEqual(d.data().rows, []);
  assert.equal(d.data().error, null);
});

test("with many open tickets and no known owner no request grows with them: the runs are read without an identifier list", async () => {
  const many = Array.from({ length: 300 }, (_, i) => ticket(i + 1));
  world({ tickets: many, noMe: true });
  d._resetMeForTests();
  await d.load();
  assert.equal(d.data().rows.length, 300);
  const r = seen.urls.find((u) => u.includes("/bb_run/"));
  assert.ok(r, "the runs are read");
  assert.ok(!r.includes("identifier") && !r.includes("owner_user_id"));
  assert.ok(r.includes("filter[f0][condition][path]=closed"));
  assert.ok(
    seen.urls.every((u) => u.length < 1500),
    "no request URL is long",
  );
});

test("a load of all tickets asks every open ticket and run, not only my conductors'", async () => {
  world();
  await d.load("all");
  const t = seen.urls.find((u) => u.includes("/bb_ticket/"));
  assert.ok(!t.includes("conductor_id.owner_user_id"));
  assert.ok(t.includes("page[limit]=100"));
  assert.equal(d.data("all").scope, "all");
  assert.equal(d.data("mine"), null);
  assert.equal(d.rows({ which: "all" }).length, 2);
});

// --- refresh ---

test("refresh loads once, skips while the data is fresh, and loads again when forced", async () => {
  world();
  await d.refresh();
  const n = seen.urls.length;
  await d.refresh();
  assert.equal(seen.urls.length, n);
  await d.refresh(true);
  assert.ok(seen.urls.length > n);
  assert.equal(fake.shared["bakers.tickets.loading.mine"], null);
});

test("refresh does nothing while another copy's load is under way", async () => {
  world();
  fake.shared["bakers.tickets.loading.mine"] = Date.now();
  await d.refresh(true);
  assert.equal(seen.urls.length, 0);
  fake.shared["bakers.tickets.loading.mine"] = Date.now() - 60000; // a stranded lock is freed
  await d.refresh(true);
  assert.ok(seen.urls.length > 0);
});

test("a failed load keeps the rows it had and shows the error, and frees the lock", async () => {
  world();
  await d.refresh(true);
  globalThis.fetch = async () => ({
    ok: false,
    status: 500,
    json: async () => ({ errors: [{ detail: "bakers is down" }] }),
  });
  await d.refresh(true);
  assert.equal(d.data().error, "bakers is down");
  assert.equal(d.data().rows.length, 2);
  assert.equal(fake.shared["bakers.tickets.loading.mine"], null);
  fake.shared["bakers.tickets"] = null;
  await d.refresh(true);
  assert.deepEqual(d.data().rows, []);
});

// --- herdr CLI runs ---

test("the herdr CLI's agents are shared with their pane, status and folder, and not asked again within seconds", async () => {
  world();
  await d.loadCli();
  assert.deepEqual(fake.shared["bakers.cli"], [
    { pane: "p1", status: "blocked", cwd: "/w/feat/x" },
    { pane: "p2", status: "idle", cwd: "" },
  ]);
  const n = log.exec.length;
  await d.loadCli();
  assert.equal(log.exec.length, n);
});

test("no herdr CLI means no CLI runs, and a ticket matches its agent by the worktree folder named like its branch", async () => {
  fake.exec = () => ({ code: 127, stdout: "not json", stderr: "" });
  await d.loadCli();
  assert.equal(fake.shared["bakers.cli"], undefined);
  fake.shared["bakers.cli"] = [{ pane: "p1", status: "blocked", cwd: "/w/feat/x" }];
  assert.equal(d.cliOf({ branch: "feat/x" }).pane, "p1");
  assert.equal(d.cliOf({ branch: "feat/y" }), null);
  assert.equal(d.cliOf({ branch: null }), null);
});

// --- rows, rank, light, words ---

const row = (id, extra = {}) => ({
  identifier: id,
  uuid: `u-${id}`,
  title: `T ${id}`,
  state: "working",
  project: { id: "pr1", name: "App" },
  labels: [],
  frozen: false,
  changed: 1,
  branch: null,
  attention: null,
  run: null,
  ...extra,
});
const setRows = (rs, which = "bakers.tickets") =>
  (fake.shared[which] = { at: Date.now(), rows: rs, error: null });

test("rows put the ones that need you first, then running, then the newest; a project filter narrows them", () => {
  fake.terminals = [
    {
      state: "live",
      address: "t1",
      status: "working",
      labels: { "bakers.ticket": "R", "bakers.run": "7" },
    },
  ];
  fake.shared["bakers.cli"] = [{ pane: "p9", status: "idle", cwd: "/w/b-idle" }];
  setRows([
    row("OLD", { changed: 1 }),
    row("NEW", { changed: 9 }),
    row("RUN", { run: { state: "running" } }),
    row("R", { changed: 3 }),
    row("REV", { attention: "review" }),
    row("PLAN", { attention: "plan_ready" }),
    row("Q", { attention: "question" }),
    row("IDLE", { branch: "b-idle", run: { state: "running" } }),
    row("OTHER", {
      project: { id: "pr2", name: "B" },
      attention: "question",
      changed: 100,
    }),
  ]);
  assert.deepEqual(
    d.rows({ project: null }).map((r) => r.identifier),
    ["OTHER", "Q", "PLAN", "REV", "IDLE", "R", "RUN", "NEW", "OLD"],
  );
  assert.deepEqual(
    d.rows({ project: "pr2" }).map((r) => r.identifier),
    ["OTHER"],
  );
  const r = d.rows({ project: null }).find((x) => x.identifier === "R");
  assert.deepEqual(r.terminal, { address: "t1", status: "working", run: "7" });
  assert.equal(r.cli, null);
  assert.equal(d.rows({ project: null }).find((x) => x.identifier === "IDLE").cli.pane, "p9");
});

test("rows follow the project the Tickets list picked, and none are shown before a load", () => {
  assert.deepEqual(d.rows(), []);
  setRows([row("A"), row("B", { project: { id: "pr2", name: "B" } })]);
  fake.shared["bakery.tickets.project"] = "pr2";
  assert.deepEqual(
    d.rows().map((r) => r.identifier),
    ["B"],
  );
});

test("a ticket is found in either set; the projects list counts the rows of each project by name", () => {
  setRows([row("A"), row("B", { project: { id: "pr2", name: "Alpha" } }), row("C")]);
  setRows([row("Z")], "bakers.tickets.all");
  assert.equal(d.findRow("A").identifier, "A");
  assert.equal(d.findRow("Z").identifier, "Z");
  assert.equal(d.findRow("nope"), null);
  assert.deepEqual(d.projects(), [
    { id: "pr2", name: "Alpha", count: 1 },
    { id: "pr1", name: "App", count: 2 },
  ]);
  assert.deepEqual(d.projects("all"), [{ id: "pr1", name: "App", count: 1 }]);
});

test("the light shows a blocked agent or a question as blocked, an attention as waiting, the agent's status, else the run", () => {
  const T = (status) => ({ terminal: { status } });
  assert.equal(d.light(T("blocked")), "blocked");
  assert.equal(d.light({ cli: { status: "blocked" } }), "blocked");
  assert.equal(d.light({ attention: "question" }), "blocked");
  assert.equal(d.light({ attention: "review" }), "waiting");
  assert.equal(d.light(T("working")), "working");
  assert.equal(d.light({ cli: { status: "working" } }), "working");
  assert.equal(d.light(T("idle")), "idle");
  assert.equal(d.light({ run: { state: "running" } }), "running");
  assert.equal(d.light({ run: { state: "done" } }), "idle");
  assert.equal(d.light({}), "idle");
});

test("an agent that ended its turn with its run open waits for the developer", () => {
  assert.equal(d.turnWaits({ run: {}, terminal: { status: "idle" } }), true);
  assert.equal(d.turnWaits({ run: {}, cli: { status: "done" } }), true);
  assert.equal(d.turnWaits({ run: {}, terminal: { status: "working" } }), false);
  assert.equal(d.turnWaits({ terminal: { status: "idle" } }), false);
});

test("the run line says the ticket's state, where the agent runs and what it does, and how long the run is on", () => {
  const ago = (min) => Date.now() - min * 60000;
  assert.equal(
    d.runLine({
      state: "working",
      terminal: { status: "blocked" },
      run: { started: ago(5) },
    }),
    "working · waits for you · 5m",
  );
  assert.equal(d.runLine({ state: "working", terminal: { status: "live2" } }), "working · live2");
  assert.equal(d.runLine({ state: "working", terminal: { status: null } }), "working · live");
  assert.equal(
    d.runLine({
      state: "working",
      cli: { status: "idle" },
      run: { started: ago(120) },
    }),
    "working · herdr CLI · idle · 2h",
  );
  assert.equal(
    d.runLine({
      state: "working",
      run: { state: "running", started: ago(3000) },
    }),
    "working · running, no terminal here · 2d",
  );
  assert.equal(
    d.runLine({
      state: "review",
      run: { state: "failed", started: Date.now() },
    }),
    "review · failed · now",
  );
  assert.equal(d.runLine({ state: "todo" }), "todo");
});

test("why says what the row waits for: the agent in the app, in the herdr CLI, or the attention", () => {
  assert.equal(d.why({ terminal: { status: "blocked" } }), "Agent waits for you");
  assert.equal(d.why({ cli: { status: "blocked" } }), "Agent waits for you (herdr CLI)");
  assert.equal(d.why({ attention: "plan_ready" }), "Plan ready");
  assert.equal(d.why({ attention: "question" }), "Asked a question");
  assert.equal(d.why({}), null);
});

test("the scope is my conductors' tickets unless the list or the config says all; setScope all loads them", async () => {
  assert.equal(d.scope(), "mine");
  fake.shared["bakery.config"] = { file: { bakers_scope: "all" } };
  assert.equal(d.scope(), "all");
  fake.shared["bakers.scope"] = "mine";
  assert.equal(d.scope(), "mine");
  world();
  fake.shared["bakery.tickets.project"] = "pr1";
  d.setScope("all");
  assert.equal(fake.shared["bakers.scope"], "all");
  assert.equal(fake.shared["bakery.tickets.project"], null);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(d.data("all").scope, "all");
  d.setScope("mine");
  assert.equal(fake.shared["bakers.scope"], "mine");
});

// --- opening ---

const live = {
  state: "live",
  address: "t1",
  status: "working",
  labels: { "bakers.ticket": "APP-1" },
};
const runs = () =>
  log.run
    .filter(([n]) => n !== "layout.select" && n !== "layout.show")
    .map(([n, a]) => [n, a.id ?? a.terminal]);
const screens = () => log.run.filter(([n]) => n === "layout.select").map(([, a]) => a.child);

test("opening a ticket shows its page on the Ticket tab and its identifier as the open ticket", () => {
  d.openTicket(row("APP-1"));
  assert.equal(fake.shared["bakers.ticket.open"], "APP-1");
  assert.equal(fake.shared["bakers.detail"].tab, "ticket");
  assert.equal(fake.shared["bakers.detail"].project, "pr1");
  assert.deepEqual(screens(), ["ticket"]);
  assert.ok(log.run.some(([n, a]) => n === "layout.show" && a.id === "ticket-head"));
});

test("the Ask tab shows the Asks screen", () => {
  d.openDetail(row("APP-1"), "ask");
  assert.deepEqual(screens(), ["asks"]);
});

test("the Run tab of a ticket with a live terminal opens that run's chat in its tab", () => {
  fake.terminals = [live];
  fake.agents = [agent("t1", "working")];
  d.openDetail(row("APP-1"), "run");
  assert.deepEqual(runs(), [
    ["space.select", "sp1"],
    ["tab.select", "tb-t1"],
    ["agent.focus", "t1"],
  ]);
  assert.equal(fake.shared["bakery.agent"], "t1");
  assert.equal(d.openRun(row("NONE")), false);
  assert.equal(d.openRun(row("APP-1")), true);
});

test("the Run tab of an ended run shows the run's log in the chat, with a note that the agent cannot reply", async () => {
  fake.exec = () => ok("/h/s.jsonl\n");
  d.openDetail(
    row("APP-1", {
      title: "Fix it",
      run: { number: 4 },
      attention: "review",
      branch: "feat/x",
    }),
    "run",
  );
  await new Promise((r) => setTimeout(r, 10));
  const l = fake.shared["bakers.chat.log"];
  assert.deepEqual([l.identifier, l.path, l.waits, l.live], ["APP-1", "/h/s.jsonl", true, false]);
  assert.equal(l.title, "APP-1 · Fix it · run #4 · ended, its log");
  assert.equal(
    l.note,
    "APP-1: Ready for review. The run has ended; its agent cannot take a reply.",
  );
  assert.deepEqual(screens(), ["chat"]);
  d.openDetail(row("APP-2", { branch: "feat/y" }), "run");
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(
    fake.shared["bakers.chat.log"].note,
    "This run has ended. Its agent cannot take a reply.",
  );
});

test("the Run tab of a run in the herdr CLI shows its log as live and says to answer under Ask", async () => {
  fake.exec = () => ok("/h/s.jsonl\n");
  const r = row("APP-1", {
    branch: "feat/x",
    cli: { pane: "p1", status: "blocked", cwd: "/w/feat/x" },
  });
  d.openDetail(r, "run");
  await new Promise((res) => setTimeout(res, 10));
  const l = fake.shared["bakers.chat.log"];
  assert.equal(l.live, true);
  assert.equal(l.title, "APP-1 · T APP-1 · herdr CLI p1, read from its log");
  assert.equal(
    l.note,
    "APP-1 runs in the herdr CLI (p1): Agent waits for you (herdr CLI). Answer it under Ask.",
  );
});

test("the Run tab of a ticket with no log falls back to the Ticket tab with a note", async () => {
  fake.exec = () => ok("");
  d.openDetail(row("APP-1", { branch: "feat/x" }), "run");
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(fake.shared["bakers.detail"].tab, "ticket");
  assert.equal(
    fake.shared["bakers.detail"].note,
    "No run of this ticket left a log on this computer.",
  );
  assert.deepEqual(screens(), ["ticket"]);
  fake.exec = () => {
    throw new Error("boom");
  };
  log.run.length = 0; // only the failing lookup's own layout calls count below
  d.openDetail(row("APP-1", { branch: "feat/x" }), "run");
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(screens().at(-1), "ticket");
});

// --- focus, requests ---

test("a run terminal with an agent and a tab opens that tab and its chat", () => {
  fake.agents = [agent("t1", "working")];
  d.focusRun("t1");
  assert.deepEqual(runs(), [
    ["space.select", "sp1"],
    ["tab.select", "tb-t1"],
    ["agent.focus", "t1"],
  ]);
});

test("a run terminal without a tab is kept, then its tab shows once Herdr has it; a stale wait is dropped", () => {
  const cx = fakeCx();
  d.startData(cx);
  const focus = cx.timers.find((t) => t.ms === 300).f;
  d.focusRun("t9");
  assert.deepEqual(runs(), [["terminal.keep", "t9"]]);
  assert.equal(fake.shared["bakers.pendingFocus"].address, "t9");
  focus();
  assert.ok(fake.shared["bakers.pendingFocus"]);
  fake.panes = [{ terminal: "t9", tab: "tb9" }];
  fake.spaces = [space("sp1", { tabs: [{ id: "tb9", panes: 1 }] })];
  focus();
  assert.equal(fake.shared["bakers.pendingFocus"], null);
  assert.ok(log.run.some(([n, a]) => n === "tab.select" && a.id === "tb9"));
  fake.shared["bakers.pendingFocus"] = {
    address: "t8",
    at: Date.now() - 20000,
  };
  focus();
  assert.equal(fake.shared["bakers.pendingFocus"], null);
});

test("another mod's request to open a ticket, with or without a tab, opens it once", () => {
  const cx = fakeCx();
  d.startData(cx);
  const focus = cx.timers.find((t) => t.ms === 300).f;
  setRows([row("APP-1")]);
  fake.shared["bakers.open.request"] = "APP-1#ask";
  focus();
  assert.equal(fake.shared["bakers.open.request"], null);
  assert.equal(fake.shared["bakers.detail"].tab, "ask");
  fake.shared["bakers.open.request"] = "APP-1";
  focus();
  assert.equal(fake.shared["bakers.detail"].tab, "ticket");
  fake.shared["bakers.open.request"] = "UNKNOWN-1";
  focus();
  assert.equal(fake.shared["bakers.open.request"], null);
});

test("starting the data loads at once and again every five seconds", async () => {
  world();
  const cx = fakeCx();
  d.startData(cx);
  await cx.settle();
  assert.ok(d.data());
  const n = seen.urls.length;
  const every = cx.timers.find((t) => t.ms === 5000).f;
  fake.shared["bakers.tickets"].at = 0;
  every(cx);
  await cx.settle();
  assert.ok(seen.urls.length > n);
  assert.ok(cx.notified >= 1);
});

// --- writes ---

test("the ticket cards' writes call the bakers tools with the ticket and what the person chose", async () => {
  fake.exec = () => ok(JSON.stringify({ comments: [] }));
  await d.actions.approvePlan("APP-1");
  await d.actions.answer("APP-1", "1. A: a) one");
  const sent = log.exec.map(([, a]) => [a[1], JSON.parse(a[3])]);
  assert.deepEqual(sent, [
    ["tool_api__bakers_ticket_transition", { ticket: "APP-1", state: "working" }],
    ["tool_api__bakers_comment_create", { ticket: "APP-1", type: "comment", body: "1. A: a) one" }],
    [
      "tool_api__bakers_ticket_update",
      { ticket: "APP-1", labels_remove: ["Question"], frozen: false },
    ],
  ]);
});

test("the ticket cards' comments are read from JSON:API: the newest 5, of a type or of any", async () => {
  world({
    comments: { plan: [{ id: "c1", type: "plan", body: "P", created: "2026-12-01T10:00:00Z" }] },
  });
  assert.deepEqual(await d.actions.comments("APP-1", "plan"), {
    comments: [{ id: "c1", type: "plan", body: "P", created: "2026-12-01T10:00:00Z", author: "" }],
  });
  await d.actions.comments("APP-1");
  const c = seen.urls.filter((u) => u.includes("/bb_comment/"));
  assert.equal(c.length, 2);
  assert.ok(c[0].includes("path]=bb_comment_type") && c[0].includes("value][]=plan"));
  assert.ok(!c[1].includes("path]=bb_comment_type"));
  assert.ok(c.every((u) => u.includes("page[limit]=5") && u.includes("value]=APP-1")));
  assert.equal(toolRuns().length, 0);
});
