// The Bakery's ticket feed, the feed cases of bk-data: what one load asks the bakers API and CLI and the rows it
// makes, how a refresh is spaced and fails, the herdr CLI's runs, the rows, scope and projects, and the cards' comments.
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { fake, log, seedFeed, unworld, useBakery } from "../fixtures/bakery.ts";

const api = await import("../../mods/bakers/core/api.js");
const { bakery } = await import("../../mods/bakers/ticket/store.js");
const { loadCli } = await import("../../mods/bakers/core/terminal.js");
const { cliOf } = await import("../../mods/bakers/ticket/presenter/bakery.js");
// bk/data.js's functions, from where they live now.
const d = { ...bakery, loadCli, cliOf, actions: { comments: bakery.comments } };

useBakery();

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
  api._resetForTests();
  d._resetMeForTests();
});
afterEach(unworld);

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
  seedFeed("mine", null);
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
const setRows = (rs, which = "mine") => seedFeed(which, { at: Date.now(), rows: rs, error: null });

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
  setRows([row("Z")], "all");
  assert.equal(d.findRow("A").identifier, "A");
  assert.equal(d.findRow("Z").identifier, "Z");
  assert.equal(d.findRow("nope"), null);
  assert.deepEqual(d.projects(), [
    { id: "pr2", name: "Alpha", count: 1 },
    { id: "pr1", name: "App", count: 2 },
  ]);
  assert.deepEqual(d.projects("all"), [{ id: "pr1", name: "App", count: 1 }]);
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

// --- comments ---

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
