// The view modes of a ticket: raw data in, props out. No elements, no calls.
import { expect, test } from "bun:test";
import "../harness";

const { agentLine } = await import("../../mods/bakers/ticket/presenter/field/agent-line.js");
const { card, KEY_HINT } = await import("../../mods/bakers/ticket/presenter/card.js");
const { full, needsCard } = await import("../../mods/bakers/ticket/presenter/full.js");
const { context } = await import("../../mods/bakers/ticket/presenter/context.js");
const { railLabel, scopeLabel, statusParts } = await import(
  "../../mods/bakers/ticket/presenter/counts.js"
);
const { notification } = await import("../../mods/bakers/ticket/presenter/notification.js");
const { search } = await import("../../mods/bakers/ticket/presenter/search.js");
const { stateItems } = await import("../../mods/bakers/ticket/operations/state.js");

const NOW = Date.parse("2026-11-15T12:00:00Z");
const min = (m: number) => NOW - m * 60000;
const running = { agent: "claude", state: "running", started_at: min(60) / 1000, closed: false };

test("agent line: asking, working, no run", () => {
  expect(
    agentLine(
      { run: running, why: "Asked a question", since: min(35) },
      { address: "studio-mac/t7" },
      NOW,
    ),
  ).toMatchObject({
    tone: "blocked",
    ring: false,
    text: "Claude Code needs you",
    rest: "on studio-mac, 35m",
    line: "Claude Code needs you on studio-mac, 35m",
  });
  expect(agentLine({ run: running, why: null, since: null }, { address: "t7" }, NOW).line).toBe(
    "Claude Code working on this computer, 1h",
  );
  expect(agentLine({ run: null, why: null, since: null, runner: null }, null, NOW)).toMatchObject({
    tone: "muted",
    ring: true,
    text: "No active run, no runner",
    line: "No active run, no runner",
  });
  expect(agentLine({ run: null, why: null, since: null, runner: "c1" }, null, NOW).text).toBe(
    "No active run",
  );
});

const base = {
  id: "SHOP-41",
  title: "Checkout fails with an empty cart",
  state: "working",
  type: "bug",
  labels: ["auto", "ui"],
  assignee: "pg",
  why: null,
  since: min(120),
  run: null,
  runner: "c1",
};

test("card: the fields in the order of the rows", () => {
  const vm = card(
    { ...base, why: "Asked a question", since: min(35), run: running },
    { selected: true, now: NOW },
  );
  expect(Object.keys(vm)).toEqual([
    "key",
    "selected",
    "id",
    "state",
    "type",
    "age",
    "title",
    "why",
    "labels",
    "assignee",
    "agent",
  ]);
  expect(vm).toEqual({
    key: "SHOP-41",
    selected: true,
    id: "SHOP-41",
    state: "working",
    type: "bug",
    age: "35m",
    title: "Checkout fails with an empty cart",
    why: "Asked a question",
    labels: ["auto", "ui"],
    assignee: "pg",
    agent: { tone: "blocked", ring: false, text: "Claude Code needs you" },
  });
});

test("card: why only when it needs you; the agent text names the machine", () => {
  const quiet = card(base, { selected: false, now: NOW });
  expect(quiet.why).toBeNull();
  expect(quiet.agent).toEqual({ tone: "muted", ring: true, text: "No active run" });
  expect(quiet.age).toBe("2h");
  const r = { ...base, run: running, machine: "studio-mac" };
  expect(card(r, { selected: false, now: NOW }).agent).toEqual({
    tone: "working",
    ring: false,
    text: "Claude Code working, studio-mac",
  });
  expect(
    card({ ...base, since: null, type: null, assignee: null }, { selected: false, now: NOW }),
  ).toMatchObject({ age: "", type: "", assignee: "" });
  expect(KEY_HINT).toContain("The filter bar narrows the list");
});

const detail = {
  ticket: {
    identifier: "SHOP-41",
    state: "working",
    frozen: true,
    frozen_at: new Date(min(35)).toISOString(),
    title: "T",
    description: "D",
    type: "bug",
    recipe: "matt",
    labels: ["Question"],
    branch_name: "b",
    assignee: "cw",
    reviewers: [],
    links: [{ uri: "u", title: "MR !91" }],
    runner: "c1",
  },
  comments: [
    {
      id: "p1",
      type: "plan",
      author: "Claude Code",
      created: new Date(min(120)).toISOString(),
      body: "## Plan\n\nMore.",
    },
    {
      id: "q1",
      type: "question",
      author: "Claude Code",
      created: new Date(min(35)).toISOString(),
      body: "Redirect or page?",
    },
  ],
  runs: [running],
  why: "Asked a question",
  since: min(35),
};

test("full: header, card and comments", () => {
  const vm = full(detail, { terminal: null, now: NOW });
  expect(vm).toMatchObject({
    id: "SHOP-41",
    state: "working",
    frozen: true,
    title: "T",
    commentsHeading: "Comments 2, newest last",
  });
  expect(vm.agent.line).toBe("Claude Code needs you, 35m");
  expect(vm.needs).toEqual({
    kind: "question",
    label: "NEEDS YOU",
    title: "Asked a question, 35m ago",
    text: "Redirect or page?",
    hint: "A acts on this card",
  });
  expect(vm.comments.map((c: any) => [c.meta, c.foldable, c.firstLine, c.marked])).toEqual([
    [["Claude Code", "plan", "2h"], true, "Plan", false],
    [["Claude Code", "question", "35m"], false, "Redirect or page?", true],
  ]);
  expect(needsCard({ ...detail, why: null }, NOW)).toBe(null);
  expect(
    needsCard({ ...detail, why: "Plan ready for approval", since: min(12) }, NOW),
  ).toMatchObject({ kind: "plan", title: "Plan ready for approval, 12m ago", text: "Plan" });
});

test("full: the header names the newest open run, as the list and the panel do", () => {
  const older = { agent: "claude", state: "running", started_at: min(90) / 1000, closed: false };
  const newer = { agent: "codex", state: "running", started_at: min(10) / 1000, closed: false };
  for (const runs of [
    [older, newer],
    [newer, older],
  ]) {
    const d = { ...detail, runs, why: null, since: null };
    expect(full(d, { terminal: null, now: NOW }).agent.line).toBe("Codex working, 10m");
  }
});

test("context: the panel's sections", () => {
  const vm = context(detail, {
    terminal: null,
    reason: "No live run terminal",
    now: NOW,
    activity: null,
    activityServed: false,
  });
  expect(vm.sub).toBe("working, frozen");
  expect(vm.agent).toMatchObject({
    text: "Claude Code needs you",
    rest: "35m",
    show: "No live run terminal",
    cancel: null,
    hint: "R moves, G shows the agent.",
  });
  const none = { empty: true, locked: false, reason: null, base: null };
  const set = { empty: false, locked: false, reason: null };
  expect(vm.properties).toEqual([
    { field: "assignee_user_id", label: "Assignee", value: "cw", ...set, base: null },
    { field: "reviewers", label: "Reviewers", value: "None", ...none, base: [] },
    { field: "ticket_type", label: "Type", value: "bug", ...set, base: "bug" },
    { field: "priority", label: "Priority", value: "None", ...none },
    { field: "labels", label: "Labels", value: ["Question"], ...set, base: ["Question"] },
    { field: "conductor_id", label: "Runner", value: "None", ...none, base: "c1" },
    { field: "recipe", label: "Recipe", value: "matt", ...set, base: "matt" },
    { field: "time_estimate", label: "Estimate", value: "None", ...none },
    { field: "time_logged", label: "Spent", value: "None", ...none },
  ]);
  expect(vm.relations).toEqual({
    summary: "0 set",
    fields: [
      { field: "parent_id", label: "Parent", value: "None", ...none },
      { field: "blocked_by", label: "Blocked by", value: "None", ...none, base: [] },
      { field: "origin", label: "Origin", value: "None", url: null, ...none },
    ],
  });
  expect(vm.code).toEqual({
    summary: "b",
    rows: [{ field: "branch_name", label: "Branch", value: "b" }],
  });
  expect(vm.links).toEqual([{ title: "MR !91", uri: "u" }]);
  expect(vm.status).toEqual({ text: "Yes, 35m", form: "unfreeze", label: "Unfreeze..." });
  expect(vm.activity).toEqual({ api: true, items: [] });
  const withActivity = context(detail, {
    terminal: null,
    reason: null,
    now: NOW,
    activityServed: true,
    activity: [
      {
        kind: "status_changed",
        previous: "qualification",
        next: "working",
        created: new Date(min(60)).toISOString(),
      },
      { kind: "claimed", step: "working", created: new Date(min(60)).toISOString() },
      { kind: "created", actor: "pg", created: new Date(min(180)).toISOString() },
      { kind: "review_requested", created: new Date(min(5)).toISOString() },
    ],
  });
  expect(withActivity.activity).toEqual({
    api: false,
    items: [
      { text: "qualification to working", age: "1h" },
      { text: "Run started, working", age: "1h" },
      { text: "Created by pg", age: "3h" },
      { text: "Review requested", age: "5m" },
    ],
  });
  expect(vm.runs).toEqual({
    earlier: 0,
    steps: [{ state: "running", agent: "Claude Code", age: "1h" }],
    empty: null,
    all: [{ state: "running", agent: "Claude Code", age: "1h" }],
  });
});

const o = { terminal: null, reason: null, now: NOW, activity: null, activityServed: true };
const run = (state: string, m: number) => ({ state, agent: "claude", started_at: min(m) / 1000 });

test("context: the run trail shows +N earlier only past two runs, oldest first", () => {
  const trail = (runs: any[]) => context({ ...detail, runs }, o).runs;
  expect(trail([])).toEqual({ earlier: 0, steps: [], empty: "No runs yet", all: [] });
  expect(trail([run("done", 30)]).steps.map((r: any) => r.state)).toEqual(["done"]);
  const two = trail([run("done", 150), run("running", 30)]);
  expect([two.earlier, two.steps.map((r: any) => r.age)]).toEqual([0, ["2h", "30m"]]);
  // the server's order is not the trail's: the newest two by start, oldest first
  const three = trail([run("running", 10), run("done", 300), run("failed", 120)]);
  expect(three.earlier).toBe(1);
  expect(three.steps.map((r: any) => r.state)).toEqual(["failed", "running"]);
  expect(three.all.map((r: any) => r.state)).toEqual(["done", "failed", "running"]);
  expect(three.empty).toBeNull();
});

test("context: documents are the present kinds in web order, the newest of each", () => {
  const c = (id: string, type: string, m: number, body = id) => ({
    id,
    type,
    author: "Claude Code",
    created: new Date(min(m)).toISOString(),
    body,
  });
  const docs = context(
    {
      ...detail,
      comments: [
        c("r1", "review", 5),
        c("p0", "plan", 300, "old plan"),
        c("t1", "test", 50),
        c("p2", "plan", 40, "new plan"),
        c("s1", "spec", 60),
        c("q1", "question", 1),
      ],
    },
    o,
  ).documents;
  expect(docs.map((d: any) => [d.type, d.label, d.comment.key, d.comment.body])).toEqual([
    ["spec", "Spec", "s1", "s1"],
    ["plan", "Plan", "p2", "new plan"],
    ["test", "Test plan", "t1", "t1"],
    ["review", "Review", "r1", "r1"],
  ]);
  expect(docs[0].comment.meta).toEqual(["Claude Code", "spec", "1h"]);
  expect(context({ ...detail, comments: [] }, o).documents).toEqual([]);
});

test("context: reviews are the review comments, newest last, folded", () => {
  const review = (id: string, m: number) => ({
    id,
    type: "review",
    author: "pg",
    created: new Date(min(m)).toISOString(),
    body: `Verdict ${id}\n\nMore.`,
  });
  // comments come oldest first (toDetail sorts them)
  const vm = context({ ...detail, comments: [review("r1", 60), review("r2", 5)] }, o);
  expect(vm.reviews.map((r: any) => [r.key, r.firstLine, r.foldable])).toEqual([
    ["r1", "Verdict r1", true],
    ["r2", "Verdict r2", true],
  ]);
  expect(context(detail, o).reviews).toEqual([]);
});

test("context: properties read like the web; an older server's missing values are None", () => {
  const value = (ticket: any, field: string) => {
    const vm = context({ ...detail, ticket: { ...detail.ticket, ...ticket } }, o);
    const row = [...vm.properties, ...vm.relations.fields].find((p: any) => p.field === field);
    if (!row) throw new Error(`no row for ${field}`);
    return row;
  };
  expect(value({ priority: 1 }, "priority").value).toBe("High");
  expect(value({ priority: 2 }, "priority").value).toBe("Medium");
  expect(value({ priority: 3 }, "priority").value).toBe("Low");
  expect(value({ priority: 7 }, "priority").value).toBe("7");
  expect(value({ time_estimate: 28800 }, "time_estimate").value).toBe("8h");
  expect(value({ time_estimate: 1800 }, "time_estimate").value).toBe("30m");
  expect(value({ time_estimate: 5400 }, "time_estimate").value).toBe("1h 30m");
  expect(value({ runnerInfo: { label: "studio-mac" } }, "conductor_id").value).toBe("studio-mac");
  expect(value({ reviewers: ["pg", "cw"] }, "reviewers").value).toBe("pg, cw");
  expect(
    value({ reviewerUsers: [{ uuid: "a", name: "Kim" }], reviewers: ["kim"] }, "reviewers").value,
  ).toBe("Kim");
  expect(value({ assigneeUser: { uuid: "a", name: "Kim Lee" } }, "assignee_user_id").value).toBe(
    "Kim Lee",
  );
  expect(value({ time_logged: 5400 }, "time_logged").value).toBe("1h 30m");
  expect(value({ blockedBy: [{ uuid: "u7", identifier: "SHOP-7" }] }, "blocked_by").value).toBe(
    "SHOP-7",
  );
  expect(value({ parent: "SHOP-7" }, "parent_id").value).toBe("SHOP-7");
  expect(value({ origin: "https://x.example/1" }, "origin")).toMatchObject({
    value: "https://x.example/1",
    url: "https://x.example/1",
  });
  expect(value({ origin: "Support call" }, "origin")).toMatchObject({
    value: "Support call",
    url: null,
  });
  expect(value({ state: "done" }, "labels").locked).toBe(true);
  const bare = context(
    { ...detail, ticket: { identifier: "OLD-1", state: "working" }, runs: undefined },
    o,
  );
  expect(bare.properties.filter((p: any) => p.field !== "labels").map((p: any) => p.value)).toEqual(
    Array(8).fill("None"),
  );
  expect(bare.relations.fields.map((p: any) => p.value)).toEqual(Array(3).fill("None"));
  expect(bare.code).toEqual({ summary: "", rows: [] });
  expect(bare.links).toEqual([]);
  expect(bare.status).toEqual({ text: "No", form: "freeze", label: "Freeze..." });
});

test("context: every link, titled by its uri when it has no title", () => {
  const vm = context(
    {
      ...detail,
      ticket: { ...detail.ticket, links: [{ uri: "a", title: "A" }, { uri: "https://b" }] },
    },
    o,
  );
  expect(vm.links).toEqual([
    { title: "A", uri: "a" },
    { title: "https://b", uri: "https://b" },
  ]);
});

test("counts: rail and status", () => {
  expect(railLabel(2)).toEqual({
    text: "b 2",
    aria: "bakers, My runs: 2 tickets",
    tone: "blocked",
  });
  expect(railLabel(1).aria).toBe("bakers, My runs: 1 ticket");
  expect(railLabel(0)).toEqual({ text: "b", aria: "bakers, My runs: 0 tickets", tone: "accent" });
  expect(
    statusParts({ scope: "acme-shop", count: 2, updated: min(1), failure: null, now: NOW }),
  ).toEqual([
    { text: "acme-shop" },
    { text: "My runs 2", tone: "blocked", strong: true },
    { text: "updated 1m ago" },
  ]);
  expect(
    statusParts({ scope: "acme-shop", count: 0, updated: min(1), failure: null, now: NOW }),
  ).toEqual([{ text: "acme-shop" }, { text: "updated 1m ago" }]);
  expect(
    statusParts({
      scope: "All projects",
      count: 0,
      updated: null,
      failure: { kind: "offline", message: "x" },
      now: NOW,
    }),
  ).toEqual([{ text: "bakers offline" }]);
  // a failure before the first answer names itself; after one the last rows stay named
  const failed = { kind: "failed", message: "HTTP 500" };
  expect(
    statusParts({ scope: "All projects", count: 0, updated: null, failure: failed, now: NOW }),
  ).toEqual([{ text: "HTTP 500" }]);
});

test("the status names the project choice: every project, the one chosen, or how many", () => {
  const choices = [
    { uuid: "p1", name: "acme-shop" },
    { uuid: "p2", name: "acme-api" },
  ];
  expect(scopeLabel([], choices)).toBe("All projects");
  expect(scopeLabel(["p2"], choices)).toBe("acme-api");
  expect(scopeLabel(["p9"], choices)).toBe("1 project");
  expect(scopeLabel(["p1", "p2"], choices)).toBe("2 projects");
});

const { ticketActions } = await import("../../mods/bakers/ticket/operations/actions.js");
const { moreItems } = await import("../../mods/bakers/ticket/operations/more.js");
const withRuns = (o: any = {}) => ({
  ticket: { identifier: "SHOP-41", frozen: false, ...o },
  runs: o.runs ?? [],
});

test("ticketActions: the web's actions in its order, then the panel's own, with keys and actions", () => {
  const a = ticketActions(withRuns({ state: "working", runs: [{ closed: false }] }), null);
  expect(a.map((x: any) => x.label)).toEqual([
    "Edit...",
    "Cancel ticket...",
    "Freeze...",
    "Restart runs...",
    "Copy identifier",
    "Show agent",
    "Change state...",
    "Move to...",
    "Cancel run...",
  ]);
  expect(a.map((x: any) => x.keys ?? null)).toEqual([
    "E",
    "X",
    "F",
    null,
    "Y",
    "G",
    null,
    "R",
    null,
  ]);
  expect(a.every((x: any) => !x.reason)).toBe(true);
  const by = (k: string): any => a.find((x: any) => x.key === k);
  expect(by("edit").action).toEqual(["form.open", "edit", { ticket: "SHOP-41" }]);
  expect(by("cancelTicket").action).toEqual([
    "form.open",
    "state",
    { ticket: "SHOP-41", from: "working", to: "cancelled" },
  ]);
  expect(by("freeze").action).toEqual(["form.open", "freeze", { ticket: "SHOP-41" }]);
  expect(by("restart").action).toEqual(["form.open", "restart", { ticket: "SHOP-41" }]);
  expect(by("copy").action).toEqual(["copy", "SHOP-41"]);
  expect(by("agent").action).toEqual(["ticket.showAgent", "SHOP-41"]);
  expect(by("state")).toMatchObject({ step: "state" });
  expect(by("move").action).toEqual(["ticket.move", "SHOP-41"]);
  expect(by("cancel").action).toEqual(["form.open", "cancel", { ticket: "SHOP-41" }]);
});

test("ticketActions: frozen gives Unfreeze and no restart; no active run and no terminal give reasons", () => {
  const a = ticketActions(
    withRuns({ frozen: true, runs: [{ closed: true }] }),
    "No live run terminal",
  );
  const by = (k: string): any => a.find((x: any) => x.key === k);
  expect(by("freeze")).toMatchObject({
    label: "Unfreeze...",
    action: ["form.open", "unfreeze", { ticket: "SHOP-41" }],
  });
  expect(by("restart").reason).toBe("A frozen ticket has no runs to restart.");
  expect(by("agent").reason).toBe("No live run terminal");
  expect(by("cancel").reason).toBe("No active run");
  expect(by("edit").reason).toBeFalsy();
});

test("ticketActions: a closed ticket can be neither edited, cancelled nor restarted", () => {
  for (const o of [{ state: "done" }, { state: "cancelled" }, { closed: true }]) {
    const a = ticketActions(withRuns(o), null);
    const by = (k: string): any => a.find((x: any) => x.key === k);
    for (const k of ["edit", "cancelTicket", "restart"])
      expect(by(k).reason).toBe("A closed ticket cannot be changed any more.");
  }
});

test("ticketActions follow the panel's placement of actions", async () => {
  const { PANEL_PLACEMENT } = await import("../../mods/bakers/ticket/placement.js");
  const NAMES: Record<string, string> = {
    edit: "Edit",
    cancelTicket: "Cancel ticket",
    freeze: "Freeze",
    restart: "Restart runs",
    copy: "Copy identifier",
    agent: "Show agent",
    state: "Change state",
    move: "Move to",
    cancel: "Cancel run",
  };
  const keys = ticketActions(withRuns(), null).map((x: any) => NAMES[x.key]);
  expect(keys).toEqual(PANEL_PLACEMENT.actions);
});

test("moreItems: Cancel ticket, Freeze, Restart runs, Cancel run (disabled without a run), Copy identifier", () => {
  const m = moreItems(withRuns());
  expect(m.map((i: any) => i.label)).toEqual([
    "Cancel ticket...",
    "Freeze...",
    "Restart runs...",
    "Cancel run...",
    "Copy identifier",
  ]);
  expect(m[1].disabled).toBeFalsy();
  expect(m[3].disabled).toBe(true);
  expect(m[4]).toMatchObject({ separator: true, action: ["copy", "SHOP-41"] });
  expect(moreItems(withRuns({ runs: [{ closed: false }] }))[3].disabled).toBeFalsy();
});

test("notification, search result, state menu", () => {
  expect(notification("SHOP-41", detail.comments)).toEqual({
    title: "SHOP-41 asks a question",
    body: "Redirect or page?",
    level: "warning",
    action: { name: "bakers.open:SHOP-41" },
  });
  expect(search({ identifier: "SHOP-38", title: "Slots", state: "done" })).toEqual({
    id: "SHOP-38",
    title: "Slots",
    state: "done",
    closed: true,
  });
  expect(stateItems("SHOP-56", "plan").map((i: any) => i.label)).toEqual([
    "Qualification...",
    "Plan",
    "Working...",
    "Review...",
    "Done...",
    "Cancelled...",
  ]);
  expect(stateItems("SHOP-56", "plan")[2].action).toEqual([
    "form.open",
    "state",
    { ticket: "SHOP-56", from: "plan", to: "working" },
  ]);
});

test("context: Description, Acceptance and Summary; only the description is editable, while open", () => {
  const o = { terminal: null, reason: null, now: NOW, activity: null, activityServed: true };
  const withAcceptance = {
    ...detail,
    comments: [
      ...detail.comments,
      { id: "a1", type: "acceptance", author: "pg", created: "1", body: "Old" },
      { id: "a2", type: "acceptance", author: "pg", created: "2", body: "New" },
    ],
  };
  expect(context(withAcceptance, o).sections).toEqual([
    {
      key: "description",
      title: "Description",
      body: "D",
      short: null,
      empty: null,
      editable: true,
      reason: null,
    },
    {
      key: "acceptance",
      title: "Acceptance criteria",
      body: "New",
      short: null,
      empty: null,
      editable: false,
      reason: null,
    },
    {
      key: "summary",
      title: "Summary",
      body: "",
      short: null,
      empty: "None yet.",
      editable: false,
      reason: null,
    },
  ]);
  const closed = { ...detail, ticket: { ...detail.ticket, state: "done" } };
  expect(context(closed, o).sections.map((s: any) => s.reason)).toEqual([
    "A closed ticket cannot be changed any more.",
    "A closed ticket cannot be changed any more.",
    "A closed ticket cannot be changed any more.",
  ]);
});

test("toDetail carries priority, estimate, origin and base; null when the server leaves them out", async () => {
  const { toDetail } = await import("../../mods/bakers/ticket/model.js");
  const base = { id: "u1", identifier: "T-1", title: "t", state: "working" };
  expect(
    toDetail({
      ...base,
      priority: 2,
      time_estimate: 28800,
      origin: "https://git.example/i/1",
      base_branch: "main",
    }),
  ).toMatchObject({
    priority: 2,
    time_estimate: 28800,
    origin: "https://git.example/i/1",
    base_branch: "main",
  });
  expect(toDetail(base)).toMatchObject({
    priority: null,
    time_estimate: null,
    origin: null,
    base_branch: null,
  });
});

// --- the Testing tab (HERDRAPP-50 AC7) ------------------------------------------------

const { linkKind, testing } = await import("../../mods/bakers/ticket/presenter/context.js");

test("linkKind: the web's LinkKind::fromUri arms, in their order; a stored kind wins unless doc", () => {
  expect(linkKind("https://bakers.build/ticket/abc/link/report?path=/checks")).toBe("entry");
  expect(linkKind("https://gitlab.example/a/b/-/merge_requests/9")).toBe("mr");
  expect(linkKind("https://github.com/a/b/pull/34")).toBe("mr");
  expect(linkKind("https://gitlab.example/a/b/-/jobs/7/artifacts/file/report.html")).toBe("report");
  expect(linkKind("https://ci.example/playwright-report/index.html")).toBe("report");
  expect(linkKind("https://designbook.example/x")).toBe("design");
  expect(linkKind("https://gitlab.example/a/b/-/pipelines/5")).toBe("ci");
  expect(linkKind("https://github.com/a/b/actions/runs/5")).toBe("ci");
  expect(linkKind("https://github.com/a/b/tree/feat")).toBe("branch");
  expect(linkKind("https://team.slack.com/archives/C1/p2")).toBe("chat");
  expect(linkKind("https://shop-41.ddev.site/cart")).toBe("ddev");
  expect(linkKind("https://docs.example/page")).toBe("doc");
  expect(linkKind("https://docs.example/page", "report")).toBe("report");
  expect(linkKind("https://shop-41.ddev.site/", "doc")).toBe("ddev");
  expect(linkKind("https://shop-41.ddev.site/", "nonsense")).toBe("ddev");
});

test("testing: offered only with ready-to-test; the newest instruction and the test links", () => {
  const links = [
    { uri: "https://git.example/acme/shop/merge_requests/91", title: "MR !91" },
    { uri: "https://shop-41.ddev.site/cart", title: "" },
    { uri: "https://ci.example/playwright-report/index.html", title: "Report" },
    { uri: "https://bakers.build/ticket/u41/link/login", options: { bakers: { kind: "entry" } } },
    { uri: "not a url", options: { bakers: { kind: "ddev" } } },
  ];
  const base = {
    ...detail,
    ticket: { ...detail.ticket, labels: ["ready-to-test"], links },
    comments: [
      { id: "t1", type: "testing_instruction", author: "a", created: "1", body: "Old." },
      { id: "t2", type: "testing_instruction", author: "a", created: "2", body: "Open the cart." },
    ],
  };
  expect(testing(base)).toEqual({
    available: true,
    instruction: "Open the cart.",
    empty: null,
    links: [
      { title: "shop-41.ddev.site", href: "https://shop-41.ddev.site/cart" },
      { title: "Report", href: "https://ci.example/playwright-report/index.html" },
      { title: "bakers.build", href: "https://bakers.build/ticket/u41/link/login" },
      { title: "not a url", href: "not a url" },
    ],
  });
  expect(testing({ ...base, comments: [] })).toMatchObject({
    instruction: null,
    empty: "Nothing to test yet.",
  });
  expect(testing({ ...base, ticket: { ...base.ticket, labels: [] } }).available).toBe(false);
});

// --- More: Description and Acceptance criteria shortened -------------------------------

const { clip } = await import("../../mods/bakers/ticket/presenter/context.js");

test("clip: a short text stays whole; a long one keeps its first 8 lines", () => {
  expect(clip("One\nTwo")).toBe(null);
  const lines = Array.from({ length: 12 }, (_, i) => `Line ${i + 1}`);
  expect(clip(lines.join("\n"))).toBe(lines.slice(0, 8).join("\n"));
  expect(clip(lines.slice(0, 8).join("\n"))).toBe(null);
});

test("clip: one long paragraph is cut at a word before 600 characters, with an ellipsis", () => {
  const text = "word ".repeat(200).trim();
  const short = clip(text) as string;
  expect(short.length).toBeLessThanOrEqual(601);
  expect(short.endsWith("…")).toBe(true);
  expect(text.startsWith(short.slice(0, -1).trimEnd())).toBe(true);
});

test("clip: a code fence cut open is closed", () => {
  const text = ["Intro", "```", ...Array.from({ length: 10 }, (_, i) => `code ${i}`), "```"].join(
    "\n",
  );
  const short = clip(text) as string;
  expect(short.split("\n").filter((l) => l.startsWith("```")).length).toBe(2);
});

test("context: Description and Acceptance criteria carry a short text when long; Summary never", () => {
  const o = { terminal: null, reason: null, now: NOW, activity: null, activityServed: true };
  const long = Array.from({ length: 12 }, (_, i) => `Line ${i + 1}`).join("\n");
  const d = {
    ...detail,
    ticket: { ...detail.ticket, description: long },
    comments: [
      ...detail.comments,
      { id: "a1", type: "acceptance", author: "pg", created: "1", body: long },
      { id: "s1", type: "summary", author: "pg", created: "2", body: long },
    ],
  };
  const shorts = context(d, o).sections.map((x: any) => x.short);
  expect(shorts[0]).toBe(clip(long));
  expect(shorts[1]).toBe(clip(long));
  expect(shorts[2]).toBe(null);
});
