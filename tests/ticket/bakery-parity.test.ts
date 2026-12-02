// The Bakery's reads, row rules, ticket feed and the Bakery's and the Asks' writes, now in the ticket module, as the
// legacy code did them (bk/repository.js, bk/commands.js, bk/data.js, bakers-ask/{repository,commands}.js;
// recorded while it existed): the same requests, the same calls (the tool name only by the CLI's alias), the same
// error words, the same feed.
import { afterEach, expect, setSystemTime, test } from "bun:test";
import {
  fake,
  log,
  refused as refusedRoute,
  res,
  reset,
  unworld,
  useBakery,
  world,
} from "../fixtures/bakery";

const repo: any = await import("../../mods/bakers/ticket/repository.js");
const commands: any = await import("../../mods/bakers/ticket/commands.js");
const model: any = await import("../../mods/bakers/ticket/model.js");
const presenter: any = await import("../../mods/bakers/ticket/presenter/bakery.js");
const { bakery }: any = await import("../../mods/bakers/ticket/store.js");
const { WHAT } = commands;

useBakery();
afterEach(() => {
  unworld();
  setSystemTime();
  bakery._resetMeForTests();
});

// --- reads ---

const TICKET = "bb_ticket--bb_ticket";
const COMMENT = "bb_comment--bb_comment";
const of = (id: string) => ({ ticket_id: { data: { id, type: TICKET } } });
const TICKETS = [
  res(
    TICKET,
    "u1",
    {
      identifier: "APP-1",
      title: "One",
      state: "working",
      frozen: true,
      changed: 1700000000,
      assignee_name: "Ann",
      branch_name: "feat/one",
      attention: "question",
      url: "https://b/t/1",
      description: { value: "Long", format: "markdown" },
    },
    {
      project_id: { data: { id: "pr1", type: "bb_project--bb_project" } },
      labels: {
        data: [
          { id: "l1", type: "bb_term--label" },
          { id: "l2", type: "bb_term--label" },
        ],
      },
      ticket_type: { data: { id: "ty1", type: "bb_term--type" } },
      recipe: { data: { id: "re1", type: "bb_term--recipe" } },
    },
  ),
  res(
    TICKET,
    "u2",
    { identifier: "APP-2", title: "Two", state: "plan", changed: "2026-12-01T10:00:00+00:00" },
    { project_id: { data: { id: "pr2", type: "bb_project--bb_project" } } },
  ),
  res(TICKET, "u3", { identifier: "APP-3", title: "Three", state: "todo", changed: 1.7e12 }),
  res(TICKET, "u4", { identifier: "APP-4", title: "Four", state: "todo", changed: "not a date" }),
];
const INCLUDED = [
  res("bb_project--bb_project", "pr1", { name: "App", key: "APP" }),
  res("bb_project--bb_project", "pr2", { key: "KEY" }),
  res("bb_term--label", "l1", { name: "Bug" }),
  res("bb_term--type", "ty1", { name: "Feature" }),
  res("bb_term--recipe", "re1", { name: "superpowers" }),
];
const RUNS = [
  res(
    "bb_run--bb_run",
    "r1",
    {
      state: "running",
      agent: "claude",
      started_at: "2026-12-01T09:00:00+00:00",
      drupal_internal__id: 7,
    },
    of("u1"),
  ),
  res("bb_run--bb_run", "r1b", { state: "failed", drupal_internal__id: 6 }, of("u1")),
  res("bb_run--bb_run", "r2", { state: "queued", started_at: 1700000100 }, of("u2")),
  res("bb_run--bb_run", "r9", { state: "running" }, of("u9")),
  res("bb_run--bb_run", "r3", { state: "running", started_at: null }, of("u3")),
];
const comment = (id: string, type: string | null, created: string, n: number) =>
  res(COMMENT, id, {
    bb_comment_type: type,
    created,
    body: `${id} body`,
    author_name: "pg",
    drupal_internal__id: n,
  });
const T = "2026-12-01T09:00:00+00:00";
const COMMENTS = [
  comment("c3", "summary", "2026-12-01T10:00:00+00:00", 3),
  comment("c1", "question", T, 1),
  comment("c2", "comment", T, 2),
];

/** A bakers with the tickets above; `comments: false` has none, so a comments read checks the ticket. */
function server(comments = true) {
  return world((u) => {
    if (/\/jsonapi$/.test(u)) return { meta: { links: { me: { meta: { id: "me1" } } } } };
    if (u.includes("/bb_run/")) return { data: RUNS };
    if (u.includes("/bb_comment/"))
      return { data: comments ? (u.includes("IS NULL") ? [COMMENTS[2]] : COMMENTS) : [] };
    if (u.includes("value]=NOPE-1")) return { data: [] };
    return { data: TICKETS, included: INCLUDED };
  });
}

/** The requests a read sends and what it gives (or the message it fails with). */
async function reading(read: () => Promise<unknown>, comments = true) {
  const seen = server(comments);
  let out: unknown;
  try {
    out = { value: await read() };
  } catch (e: any) {
    out = { error: String(e) };
  }
  return { requests: seen.map((s) => s.url), out };
}

const READS: [string, unknown[], boolean?][] = [
  ["openTickets", [true, "me1"]],
  ["openTickets", [true, null]],
  ["openTickets", [false, null]],
  ["openTickets", [false, "me1"]],
  ["openRuns", ["me1"]],
  ["openRuns", [null]],
  ["ticket", ["APP-1"]],
  ["ticket", ["NOPE-1"]],
  ["comments", ["APP-1", ["summary", "qualification"], 10]],
  ["comments", ["APP-1", [], 5]],
  ["comments", ["APP-1", ["comment"], 2]],
  ["comments", ["APP-1", ["question"], 5]],
  ["comments", ["APP-1", ["summary"], 10], false],
  ["comments", ["NOPE-1", ["summary"], 10], false],
];
const NEW: Record<string, string> = {
  openTickets: "bakeryTickets",
  openRuns: "bakeryRuns",
  ticket: "bakeryTicket",
  comments: "bakeryComments",
};

test("every Bakery read sends the request it sent before", async () => {
  const recorded: any[] = [];
  for (const [name, args, comments] of READS) {
    const now = await reading(() => repo[NEW[name]](...args), comments);
    recorded.push({ read: NEW[name], args, ...now });
  }
  expect(typeof repo.me).toBe("function");
  expect(recorded).toMatchSnapshot();

  // The Asks' comments of one type are the same read; only a missing ticket is checked, now with type and recipe.
  const asksNow: any[] = [await reading(() => repo.bakeryComments("APP-1", ["question"], 5))];
  for (const id of ["APP-1", "NOPE-1"]) {
    const now = await reading(() => repo.bakeryComments(id, ["question"], 5), false);
    const check = now.requests.at(-1);
    expect(check).toContain("/jsonapi/bb_ticket/bb_ticket?");
    expect(check).toContain(`filter[f0][condition][value]=${id}`);
    expect(check).toContain("include=ticket_type,recipe");
    asksNow.push(now);
  }
  expect(asksNow).toMatchSnapshot("the Asks' comments");
});

// --- writes ---

const ID = "APP-1";
/** [the legacy function it replaces, the shared call with its caller's WHAT] */
const WRITES: [string, () => Promise<unknown>][] = [
  ["bk transition", () => commands.transition(ID, "review", WHAT.bakery.transition)],
  ["bk approvePlan", () => commands.transition(ID, "working", WHAT.bakery.approvePlan)],
  ["bk setFrozen true", () => commands.setFrozen(ID, true, WHAT.bakery.setFrozen)],
  ["bk setFrozen false", () => commands.setFrozen(ID, false, WHAT.bakery.setFrozen)],
  ["bk cancelRun", () => commands.cancelRun(ID, "wrong branch", WHAT.bakery.cancelRun)],
  [
    "bk createTicket",
    () =>
      commands.create({ title: "Fix it", workflow: "bb_work", project: "p1" }, WHAT.bakery.create),
  ],
  [
    "bk createTicket without a project",
    () =>
      commands.create({ title: "Fix it", workflow: "bb_work", project: null }, WHAT.bakery.create),
  ],
  ["bk answer", () => commands.answer(ID, "1. A: a) one", WHAT.bakery.answer)],
  ["asks answer", () => commands.answer(ID, "Blue", WHAT.asks.answer)],
  ["asks approve", () => commands.transition(ID, "working", WHAT.asks.approvePlan)],
];

const REFUSAL = JSON.stringify({
  error: { message: "Ticket X is closed and can no longer be changed." },
});
type Reply = { code: number; stdout: string; stderr: string };
const ok: Reply = { code: 0, stdout: JSON.stringify(["Done.", '{"id":"x1"}']), stderr: "" };
const refused: Reply = { code: 1, stdout: "", stderr: REFUSAL };
/** How the CLI answers each call, by its position. */
const CLI: Record<string, (n: number) => Reply> = {
  ok: () => ok,
  unreadable: () => ({ code: 0, stdout: "not json", stderr: "" }),
  refused: () => refused,
  missing: () => ({ code: 127, stdout: "", stderr: "" }),
  "refused after the first": (n) => (n === 1 ? ok : refused),
};

/** The calls a write sends (the tool name without the alias prefix) and how it ends. */
async function writing(cli: (n: number) => Reply, write: () => Promise<unknown>) {
  reset();
  let n = 0;
  fake.exec = () => cli(++n);
  let out: unknown;
  try {
    out = { value: await write() };
  } catch (e: any) {
    const { name, message, tool, code, offline, unknownTool } = e;
    out = { error: { name, message, tool, code, offline, unknownTool } };
  }
  const calls = log.exec.map(([cmd, a, opts]: any) => [
    cmd,
    a[0],
    a[1].replace(/^tool_api__/, ""),
    a[2],
    a[3],
    opts,
  ]);
  return { calls, out };
}

test("every Bakery and Asks write sends what it sent before", async () => {
  const recorded: any[] = [];
  for (const [name, now] of WRITES) {
    const after = await writing(CLI.ok, now);
    expect(after.calls.length).toBeGreaterThan(0);
    recorded.push({ name, ...after });
  }
  expect(recorded).toMatchSnapshot();
});

test("every write fails with the words it failed with before", async () => {
  const recorded: any[] = [];
  const calls: any[] = [];
  const values: any[] = [];
  for (const [name, now] of WRITES)
    for (const [answer, cli] of Object.entries(CLI)) {
      if (answer === "ok") continue;
      const after = await writing(cli, now);
      recorded.push({ name, answer, error: (after.out as any).error ?? null });
      calls.push({ name, answer, calls: after.calls });
      if (!(after.out as any).error) values.push({ name, answer, value: (after.out as any).value });
    }
  const words = (name: string, answer: string) =>
    recorded.find((r) => r.name === name && r.answer === answer)?.error?.message;
  expect(words("bk approvePlan", "unreadable")).toBe(
    "bakers returned unreadable output for approve plan",
  );
  expect(words("asks approve", "unreadable")).toBe(
    "bakers returned unreadable output for tool_api__bakers_ticket_transition",
  );
  expect(recorded).toMatchSnapshot();
  expect(calls).toMatchSnapshot("the calls");
  // The failure cases that do not throw: what the write returns.
  expect(values).toMatchSnapshot("the values");
});

// --- rows ---

/** load()'s join: each ticket's first run, by the ticket's uuid. */
function joined(tickets: any[], runs: any[]) {
  const byUuid = new Map(tickets.map((t) => [t.id, t.identifier]));
  const runOf = new Map();
  for (const r of runs) {
    const id = byUuid.get(r.ticket_id?.id);
    if (id && !runOf.has(id)) runOf.set(id, model.bakeryRun(r));
  }
  return tickets.map((t) => model.bakeryRow(t, runOf.get(t.identifier)));
}

test("bakeryRow maps a ticket as bk/data load did", async () => {
  const recorded: any[] = [];
  for (const [which, owner] of [
    ["mine", "me1"],
    ["all", null],
  ] as const) {
    server();
    const rows = joined(
      await repo.bakeryTickets(which === "mine", owner),
      await repo.bakeryRuns(owner),
    );
    recorded.push(rows);
  }
  expect(recorded[0].map((r: any) => r.run?.number ?? null)).toEqual([7, null, null, null]);
  expect(recorded).toMatchSnapshot();
});

test("rank, light, why and runLine equal bk/data's for every fixture row", () => {
  const NOW = Date.parse("2026-12-01T12:00:00Z");
  setSystemTime(new Date(NOW));
  const rows: any[] = [];
  const terminals = ["blocked", "working", "idle", "done", null, "live2"].map((status) => ({
    address: "t1",
    status,
    run: "7",
  }));
  for (const terminal of [null, ...terminals])
    for (const cli of [null, "blocked", "working", "idle", "done"].map((s) =>
      s ? { pane: "p1", status: s, cwd: "/w/b" } : null,
    ))
      for (const attention of [null, "question", "plan_ready", "review"])
        for (const run of [
          null,
          { number: 7, state: "running", started: NOW - 5 * 60000, agent: null },
          { number: null, state: "failed", started: null, agent: "x" },
          { number: 3, state: "done", started: NOW - 3000 * 60000, agent: null },
        ])
          rows.push({ identifier: "APP-1", state: "working", terminal, cli, attention, run });
  const words = rows.map((r) =>
    ["rank", "light", "why", "runLine", "turnWaits"].map((f) => presenter[f](r)),
  );
  expect(words.map((w) => w.join(" | "))).toMatchSnapshot();
  // Typed: JSON tells null, undefined and "" apart, and a number from its string.
  const typed = (_: string, v: unknown) => (v === undefined ? "<undefined>" : v);
  expect(words.map((w) => JSON.stringify(w, typed))).toMatchSnapshot("words");
  expect(presenter.ATTENTION_TEXT).toMatchSnapshot("ATTENTION_TEXT");
});

// --- the feed ---

const FEED_NOW = Date.parse("2026-12-01T12:00:00Z");

/** What a refresh of the feed writes to shared (its revision; the rows stay in memory), the requests it sends, and
 *  the feed it keeps. `before` sets up the store, after the reset that empties it. */
async function refreshing(feed: any, which: string, before: () => void, route = server) {
  reset();
  setSystemTime(new Date(FEED_NOW));
  const seen = route();
  before();
  feed._resetMeForTests();
  await feed.refresh(true, which);
  return { requests: seen.map((s: any) => s.url), shared: [...log.shared], feed: feed.data(which) };
}
const tokenRefused = () => world(() => refusedRoute(401, "The token is not valid."));
/** An independent copy of a successful "mine" feed, to seed a refresh with its own prior rows. */
async function priorFeed() {
  await refreshing(bakery, "mine", () => {});
  return structuredClone(bakery.data());
}
const noTickets = () =>
  world((u) => {
    if (/\/jsonapi$/.test(u)) return { meta: { links: { me: { meta: { id: "me1" } } } } };
    if (u.includes("/bb_run/")) return { data: RUNS };
    return { data: [], included: [] };
  });

test("refresh writes the same shared feed as bk/data.js", async () => {
  const prior = await priorFeed();
  const CASES: [string, string, () => void, (() => any)?][] = [
    ["mine", "mine", () => {}],
    ["all", "all", () => {}],
    ["an empty mine reads no runs", "mine", () => {}, noTickets],
    ["a held lock", "mine", () => (bakery._loadingForTests().mine = FEED_NOW - 1000)],
    ["a refused token", "mine", () => {}, tokenRefused],
    [
      "a refused token keeps the prior rows",
      "mine",
      () => bakery._setForTests("mine", structuredClone(prior)),
      tokenRefused,
    ],
  ];
  const recorded: any[] = [];
  const requests: any[] = [];
  const feeds: any[] = [];
  for (const [name, which, before, route] of CASES) {
    const now = await refreshing(bakery, which, before, route);
    if (name.startsWith("an empty mine"))
      expect(now.requests.filter((u: string) => u.includes("/bb_run/"))).toEqual([]);
    recorded.push({ name, shared: now.shared });
    requests.push({ name, requests: now.requests });
    feeds.push({ name, feed: now.feed });
  }
  const at = (name: string) => recorded.find((r) => r.name === name).shared;
  const feedAt = (name: string) => feeds.find((r) => r.name === name).feed;
  expect(at("a held lock")).toEqual([]);
  expect(at("an empty mine reads no runs")).toEqual([
    ["bakery.tickets.rev", { mine: { at: FEED_NOW, error: false, count: 0 }, all: null }],
  ]);
  expect(feedAt("an empty mine reads no runs")).toEqual({
    at: FEED_NOW,
    me: { uuid: "me1" },
    scope: "mine",
    rows: [],
    error: null,
  });
  expect(feedAt("a refused token").error).toContain("The token is not valid.");
  expect(at("a refused token")).toEqual([
    ["bakery.tickets.rev", { mine: { at: FEED_NOW, error: true, count: 0 }, all: null }],
  ]);
  expect(feedAt("a refused token keeps the prior rows").rows).toEqual(prior.rows);
  // The seeded case has its own snapshot, so the five cases' snapshot stays as it was.
  const seeded = recorded.pop();
  expect(recorded).toMatchSnapshot();
  expect(seeded).toMatchSnapshot("a refused token keeps the prior rows");
  expect(requests).toMatchSnapshot("the requests");
  // What the shared feed held before Task 22, now in memory.
  expect(feeds).toMatchSnapshot("the feeds");
});

test("a failed refresh keeps the last rows and sets the error", async () => {
  const prior = await priorFeed();
  expect(prior.rows.length).toBe(4);
  // Each side starts from its own copy of the prior feed, so neither can change the other's rows or the expected ones.
  const failing = async (feed: any) => {
    const out = await refreshing(
      feed,
      "mine",
      () => bakery._setForTests("mine", structuredClone(prior)),
      tokenRefused,
    );
    const { requests, shared } = out;
    return { requests, shared, data: feed.data(), rows: feed.rows({ project: null }) };
  };
  const now = await failing(bakery);
  expect(now.data.rows).toEqual(prior.rows);
  expect(now.rows.map((r: any) => r.identifier)).toEqual(prior.rows.map((r: any) => r.identifier));
  expect(now.data.error).toContain("The token is not valid.");
  expect(bakery._loadingForTests().mine).toBe(null);
  expect(now).toMatchSnapshot();
});

test("comments reads the newest 5 by default, as bk/data.js did, and the newest the Asks pass", async () => {
  const urls = async (read: () => Promise<unknown>) => {
    const seen = server();
    const out = await read();
    return { out, comments: seen.map((s) => s.url).filter((u) => u.includes("/bb_comment/")) };
  };
  const five = await urls(() => bakery.comments("APP-1"));
  expect(five.comments[0]).toContain("page[limit]=5");
  const plan = await urls(() => bakery.comments("APP-1", "plan"));
  const one = await urls(() => bakery.comments("APP-1", "question", 1));
  expect(Object.keys(one.out as object)).toEqual(["comments"]);
  expect(one.comments).toHaveLength(1);
  expect(one.comments[0]).toContain("page[limit]=1");
  expect(one.comments[0]).toContain("value][]=question");
  expect({ five, plan, one }).toMatchSnapshot();
});
