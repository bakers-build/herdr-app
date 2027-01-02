// The view modes of a ticket: raw data in, props out. No elements, no calls.
import { expect, test } from "bun:test";
import "../harness";

const { comments } = await import("../../mods/bakers/ticket/presenter/full.js");
const { context } = await import("../../mods/bakers/ticket/presenter/context.js");
const { propertyParts }: any = await import("../../mods/bakers/ticket/presenter/properties.js");
const { refreshLine }: any = await import("../../mods/bakers/ticket/presenter/refresh.js");
const { search } = await import("../../mods/bakers/ticket/presenter/search.js");
const { stateItems } = await import("../../mods/bakers/ticket/operations/state.js");

const NOW = Date.parse("2026-11-15T12:00:00Z");
const min = (m: number) => NOW - m * 60000;
const running = { agent: "claude", state: "running", started_at: min(60) / 1000, closed: false };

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
};

test("comments: who, type and age, and the first line", () => {
  expect(comments(detail, NOW).map((c: any) => [c.type, c.meta, c.firstLine])).toEqual([
    ["plan", ["Plan", "Claude Code", "2h"], "More."],
    ["question", ["Question", "Claude Code", "35m"], "Redirect or page?"],
  ]);
});

test("context: the panel's sections", () => {
  const vm = context(detail, { reason: "No live run terminal", now: NOW });
  expect(vm.text).toMatchObject({
    description: "D",
    acceptance: null,
    plan: { key: "p1", body: "## Plan\n\nMore." },
    summary: null,
  });
  expect(vm.runs.all.map((r: any) => [...r.meta, r.state])).toEqual([
    ["Run", null, "1h", "running"],
  ]);
});

const o = { reason: null, now: NOW };
const run = (state: string, m: number) => ({ state, agent: "claude", started_at: min(m) / 1000 });

test("context: the runs, the newest start first, whatever the server's order", () => {
  const of = (runs: any[], reason: string | null = null) =>
    context({ ...detail, runs }, { ...o, reason }).runs;
  expect(of([])).toEqual({ all: [], empty: "No runs yet", reason: null });
  const three = of([run("running", 10), run("done", 300), run("failed", 120)]);
  expect(three.all.map((r: any) => r.state)).toEqual(["running", "failed", "done"]);
  expect(three.empty).toBeNull();
  // why there is no terminal is told only of a run that goes on
  const ended = { ...run("done", 300), closed: true };
  expect(of([run("running", 10), ended], "It is on vps").reason).toBe("It is on vps");
  expect(of([ended], "No live run terminal").reason).toBeNull();
});

test("context: a run's facts leave out what is not known", () => {
  const ended = {
    uuid: "r1",
    state: "failed",
    agent: "codex",
    started_at: null,
    ended_at: null,
    closed: true,
  };
  const { all } = context({ ...detail, runs: [ended] }, o).runs;
  expect(all[0].facts).toEqual([
    ["Result", "failed"],
    ["Agent", "Codex"],
  ]);
});

test("an expired run has ended", () => {
  const expired = {
    uuid: "r1",
    state: "expired",
    agent: "codex",
    started_at: min(60) / 1000,
    ended_at: null,
    closed: false,
  };
  const { all, reason } = context({ ...detail, runs: [expired] }, { ...o, reason: "On vps" }).runs;
  const facts = all[0].facts.map(([name]: any) => name);
  expect(facts).toContain("Started");
  expect(facts).not.toContain("Ended");
  expect(facts).not.toContain("Duration");
  expect(reason).toBeNull();
});

test("properties read like the web; an older server's missing values are None", () => {
  const shown = { runs: [], now: NOW, runner: null, since: null, dot: null };
  const rowsOf = (ticket: any, more: any = {}) =>
    propertyParts(ticket, { ...shown, ...more }).flatMap((p: any) => p.rows);
  const row = (ticket: any, field: string, more: any = {}): any =>
    rowsOf({ ...detail.ticket, ...ticket }, more).find((p: any) => p.field === field);
  const value = (ticket: any, field: string) => row(ticket, field).value;
  expect([1, 2, 3, 7].map((priority) => value({ priority }, "priority"))).toEqual([
    "High",
    "Medium",
    "Low",
    "7",
  ]);
  expect(
    [28800, 1800, 5400].map((time_estimate) => value({ time_estimate }, "time_estimate")),
  ).toEqual(["8h", "30m", "1h 30m"]);
  expect(value({ time_logged: 5400 }, "time_logged")).toBe("1h 30m");
  expect(value({ reviewers: ["pg", "cw"] }, "reviewers")).toBe("pg, cw");
  const kim = { uuid: "a", name: "Kim Lee" };
  expect(value({ reviewerUsers: [kim], reviewers: ["kim"] }, "reviewers")).toBe("Kim Lee");
  expect(value({ assigneeUser: kim }, "assignee_user_id")).toBe("Kim Lee");
  expect(row({ parent: "SHOP-7" }, "parent_id")).toMatchObject({ name: "SHOP-7", empty: false });
  const bare = rowsOf({ identifier: "OLD-1", state: "working" });
  expect(bare.filter((r: any) => r.value !== "None").map((r: any) => [r.label, r.value])).toEqual([
    ["Assignee", "Select"],
    ["Reviewers", "Select"],
    ["Type", "Select"],
    ["Priority", "Select"],
    ["Epic", "Select"],
    ["Estimate", "Set estimate"],
    ["Blocks", "Loading…"], // its search has not answered
    ["Frozen", "No"],
  ]);
  expect(bare.every((r: any) => r.empty === (r.field !== "frozen"))).toBe(true);
});

test("how a value looks says what can be done with it: chosen, typed, added to, or only read", () => {
  const looks = (ticket: any) =>
    Object.fromEntries(
      propertyParts(ticket, { runs: [], now: NOW, runner: null, since: null, dot: null })
        .flatMap((p: any) => p.rows)
        .map((r: any) => [r.field, r.reason ?? r.look]),
    );
  const open = {
    assignee_user_id: "select",
    reviewers: "select",
    ticket_type: "select",
    priority: "select",
    labels: "chips",
    parent_id: "select",
    time_estimate: "typed",
    time_logged: "plain",
    blocked_by: "chips",
    blocks: "plain",
    conductor_id: "plain",
    agent: "plain",
    recipe: "plain",
    frozen: "plain",
    branch_name: "plain",
    base_branch: "plain",
  };
  expect(looks({ state: "working" })).toEqual(open);
  const why = "A closed ticket can no longer be edited.";
  const shut = {
    ...open,
    assignee_user_id: why,
    reviewers: why,
    ticket_type: why,
    priority: why,
    labels: why,
    parent_id: why,
    blocked_by: why,
  };
  expect(looks({ state: "done", closed: true })).toEqual(shut);
  expect(looks({ state: "working", closed: true })).toEqual({ ...shut, time_estimate: why });
  const closed = propertyParts(
    { state: "done" },
    { runs: [], now: NOW, runner: null, since: null, dot: null },
  ).flatMap((p: any) => p.rows);
  expect(closed.find((r: any) => r.field === "priority")).toMatchObject({
    look: "plain",
    value: "None",
  });
});

test("Agent: on which machine, and since when it needs somebody, else since when it runs", () => {
  const age = (since: number | null, machine: string | null = null) =>
    propertyParts(detail.ticket, {
      runs: [running],
      now: NOW,
      runner: null,
      since,
      machine,
      dot: null,
    })
      .flatMap((p: any) => p.rows)
      .find((r: any) => r.field === "agent")?.beside;
  expect(age(min(35))).toBe("35m");
  expect(age(null)).toBe("1h");
  expect(age(min(5), "vps")).toBe("on vps, 5m");
});

test("refresh: how old the data is, what is wrong, and the key", () => {
  const failed = { kind: "failed", message: "HTTP 500" };
  const offline = { kind: "offline", message: "bakers offline: the bakers CLI was not found" };
  const line = (o: any) =>
    refreshLine({ failure: null, reading: false, keys: "cmd-shift-R", now: NOW, ...o });
  expect(line({ updated: min(1) })).toEqual({
    text: "1m ago",
    tooltip: "updated 1m ago (cmd-shift-R)",
    reading: false,
  });
  expect(line({ updated: min(1), failure: offline, reading: true })).toEqual({
    text: null,
    tooltip: "Refreshing… (cmd-shift-R)",
    reading: true,
  });
  expect(line({ updated: min(1), failure: offline })).toMatchObject({
    text: "offline",
    tooltip: `${offline.message} (cmd-shift-R)`,
  });
  expect(line({ updated: null, failure: offline })).toMatchObject({ text: "offline" });
  // another failure: the rows of the last read stay, and so does their age
  expect(line({ updated: min(1), failure: failed })).toMatchObject({
    text: "1m ago",
    tooltip: "HTTP 500, updated 1m ago (cmd-shift-R)",
  });
  expect(line({ updated: null, failure: failed })).toMatchObject({
    text: null,
    tooltip: "HTTP 500 (cmd-shift-R)",
  });
  expect(line({ updated: null })).toMatchObject({ text: null, tooltip: "Refresh (cmd-shift-R)" });
  expect(line({ updated: min(1), keys: null }).tooltip).toBe("updated 1m ago");
});

const { ticketMenu }: any = await import("../../mods/bakers/ticket/presenter/head.js");
const { ticketActions } = await import("../../mods/bakers/ticket/operations/actions.js");
const withRuns = (o: any = {}) => ({
  ticket: { identifier: "SHOP-41", frozen: false, ...o },
  runs: o.runs ?? [],
});

test("ticketActions: the web's actions in its order, then the panel's own, with keys and actions", () => {
  const a = ticketActions(
    withRuns({ state: "working", runs: [{ state: "running", closed: false }] }),
    null,
  );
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
    "Execute: a shell beside the run",
    "Large: the run in an overlay",
    "Blocked by...",
    "Spaces...",
  ]);
  const keyless = null;
  expect(a.map((x: any) => x.keys ?? null)).toEqual([
    ..."EXF",
    keyless,
    ..."YG",
    keyless,
    "R",
    ...[keyless, keyless, keyless, keyless, keyless],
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
  expect(by("spaces").action).toEqual(["spaces.open", "ticket", "SHOP-41"]);
});

test("Execute and Large need a live run's terminal and say why there is none", () => {
  const by = (why: string | null, k: string): any =>
    ticketActions(withRuns(), why).find((x: any) => x.key === k);
  for (const k of ["execute", "large"]) {
    expect(by("No live run terminal", k).reason).toBe("No live run terminal");
    expect(by(null, k)).toMatchObject({ reason: null, action: [`ticket.${k}`, "SHOP-41"] });
  }
});

test("Blocked by... opens the picker on what blocks it; Open origin is there only with an address", () => {
  const by = (o: any, k: string): any =>
    ticketActions(withRuns(o), null).find((x: any) => x.key === k);
  expect(by({ blockedBy: [{ uuid: "u7", identifier: "SHOP-7" }] }, "blockers").action).toEqual([
    "ticket.pick",
    "SHOP-41",
    "blocked_by",
    ["SHOP-7"],
  ]);
  expect(by({ origin: "https://x.example/1" }, "origin")).toMatchObject({
    label: "Open origin",
    action: ["web.open", "https://x.example/1"],
  });
  expect(by({ origin: null }, "origin")).toBeUndefined();
  for (const origin of ["Support call", "file:///etc"])
    expect(by({ origin }, "origin")).toMatchObject({
      label: `Copy origin: ${origin}`,
      action: ["copy", origin],
    });
  const long = "Support call ".repeat(20).trim();
  const copy = by({ origin: long }, "origin");
  expect(copy.label).toHaveLength(60);
  expect(copy.label).toEndWith("…");
  expect(copy.action).toEqual(["copy", long]);
});

test("what blocks a closed ticket can still be read, not changed", () => {
  const by = (o: any): any =>
    ticketActions(withRuns({ state: "done", ...o }), null).find((x: any) => x.key === "blockers");
  // with the blockers: one only the search found is held nowhere the action could look
  const blockedBy = [{ uuid: "u7", identifier: "SHOP-7" }];
  expect(by({ blockedBy })).toMatchObject({
    reason: null,
    action: ["ticket.blockers", blockedBy],
  });
  expect(by({}).reason).not.toBe(null);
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

test("ticketActions: a closed ticket can be neither cancelled nor restarted; its estimate only once it is done or cancelled", () => {
  for (const o of [{ state: "done" }, { state: "cancelled" }, { closed: true }]) {
    const a = ticketActions(withRuns(o), null);
    const by = (k: string): any => a.find((x: any) => x.key === k);
    for (const k of ["cancelTicket", "restart", "blockers"])
      expect(by(k).reason).toBe("A closed ticket cannot be changed any more.");
    expect(Boolean(by("edit").reason)).toBe(!o.state);
  }
});

test("AC7: a closed ticket has no Spaces..., and its menu says what is off", () => {
  for (const o of [{ state: "done" }, { state: "cancelled" }, { closed: true }]) {
    expect(ticketActions(withRuns(o), null).some((a: any) => a.key === "spaces")).toBe(false);
    const off = ticketMenu(withRuns(o), null).filter((i: any) => i.reason);
    expect(off.map((i: any) => i.label)).toEqual([
      ...(o.state ? [] : ["Edit..."]),
      "Restart runs...",
      "Cancel run...",
      "Cancel ticket...",
    ]);
  }
  expect(ticketActions(withRuns({ state: "review" }), null).at(-1)?.key).toBe("spaces");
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
    execute: "Execute",
    large: "Large",
    blockers: "Blocked by",
    spaces: "Spaces",
  };
  const keys = ticketActions(withRuns(), null).map((x: any) => NAMES[x.key]);
  expect(keys).toEqual(PANEL_PLACEMENT.actions);
});

test("search result, state menu", () => {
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
    instruction: "Open the cart.",
    steps: null,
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
});

test("a blocker the reader may not see has words of its own in the list", async () => {
  const { blockerRows }: any = await import("../../mods/bakers/ticket/presenter/blockers.js");
  expect(
    blockerRows([
      { identifier: "SHOP-7", title: "Cart" },
      { identifier: null, title: null },
    ]),
  ).toEqual([
    { label: "SHOP-7 · Cart", action: ["ticket.open", "SHOP-7"], disabled: false },
    { label: "A ticket you may not see", action: ["ticket.open", null], disabled: true },
  ]);
});
