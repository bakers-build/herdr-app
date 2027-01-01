// The tab Properties: one row per field in the boards' order, in three parts. A value one may choose
// opens its picker; nothing there is typed.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { RUNNERS, world } from "../../fixtures/runners";
import { activeSpace, backend, live, mountTicket, NOW, read, resetMod } from "../../fixtures/shop";
import { click, env, find, reset, texts, walk } from "../../harness";

const { PANEL_PLACEMENT }: any = await import("../../../mods/bakers/ticket/placement.js");
const runners: any = await import("../../../mods/bakers/runner/store.js");

const before = { ...read.u41 };
beforeEach(() => {
  reset();
  resetMod();
  setSystemTime(new Date(NOW));
});
afterEach(() => {
  setSystemTime();
  read.u41 = { ...before };
});

const USERS = [
  { id: "usr-kim", display_name: "Kim Lee" },
  { id: "usr-pat", display_name: "Pat Ray" },
];
async function tab(id = "SHOP-41", extra: Record<string, unknown> = {}) {
  activeSpace();
  backend({ jsonapi: { users: USERS }, ...extra });
  env.shared["bakers.selected"] = id;
  return (await mountTicket()).properties;
}
/** Every row as its label and what stands beside it, and the headings between them. */
function drawn(root: any) {
  const out: string[][] = [];
  walk(root, (n: any) => {
    const id = n?.calls?.id?.[0] ?? "";
    if (/^(prop|part)-/.test(id)) out.push(texts(n));
  });
  return out;
}

test("the rows of a ticket, in the boards' order", async () => {
  Object.assign(read.u41, {
    assignee: "usr-kim",
    reviewers: ["usr-kim", "usr-pat"],
    time_logged: 5400,
    parent: { identifier: "SHOP-40", title: "Checkout without an account", type: "epic" },
  });
  env.terminals = [live("t7", "SHOP-41", { status: "blocked" })];
  env.agents = [{ address: "t7", since: NOW - 35 * 60000 }];
  const root = (await tab()).render();
  expect(drawn(root)).toEqual([
    ["Assignee", "Kim Lee"],
    ["Reviewers", "Kim Lee, Pat Ray"],
    ["Type", "bug"],
    ["Priority", "Medium"],
    ["Labels", "Question", "checkout"],
    ["Epic", "SHOP-40", "Checkout without an account"],
    ["Estimate", "8h"],
    ["Spent", "1h 30m"],
    ["Run"],
    ["Runner", "studio-mac runner", "online"],
    ["Agent", "Claude Code", "35m"],
    ["Recipe", "matt"],
    ["Frozen", "Yes, 35m"],
    ["Code"],
    ["Branch", "shop-41-checkout-empty-cart"],
    ["Target", "main"],
  ]);
  expect(find(find(root, "prop-agent"), "run-dot-blocked")).toBeDefined();
  env.terminals = [live("vps/t7", "SHOP-41", { status: "blocked" })];
  env.agents = [{ address: "vps/t7", since: NOW - 5 * 60000 }];
  expect(drawn((await tab()).render())).toContainEqual(["Agent", "Claude Code", "on vps, 5m"]);
  const fields = [PANEL_PLACEMENT.properties, PANEL_PLACEMENT.run, PANEL_PLACEMENT.code].flat();
  const ids: string[] = [];
  walk(root, (n: any) => {
    const id = n?.calls?.id?.[0] ?? "";
    if (id.startsWith("prop-")) ids.push(id.slice(5));
  });
  expect(ids).toEqual(fields);
});

test("what a ticket does not have reads None, muted", async () => {
  const root = (await tab("SHOP-56")).render();
  const none = drawn(root)
    .filter((r) => r[1] === "None")
    .map((r) => r[0]);
  for (const label of ["Assignee", "Reviewers", "Priority", "Epic", "Spent", "Agent", "Branch"])
    expect(none).toContain(label);
  expect(find(root, "value-priority").calls.text_color).toEqual(["muted"]);
  expect(texts(find(root, "prop-frozen"))).toEqual(["Frozen", "No"]);
});

test("a parent that is no epic is called Parent", async () => {
  read.u41.parent = { identifier: "SHOP-7", title: "Cart", type: "feature" };
  expect(drawn((await tab()).render())).toContainEqual(["Parent", "SHOP-7", "Cart"]);
});

test("a click on what one chooses opens its picker on the value shown; the rest is only read", async () => {
  Object.assign(read.u41, { assignee: "usr-kim", reviewers: ["usr-kim"] });
  const copy = await tab();
  const cases: [string, unknown][] = [
    ["assignee_user_id", "usr-kim"],
    ["reviewers", ["usr-kim"]],
    ["ticket_type", "bug"],
    ["priority", 2],
    ["labels", ["Question", "checkout"]],
    ["conductor_id", "c1"],
    ["recipe", "matt"],
  ];
  for (const [field, base] of cases) {
    env.calls.length = 0;
    click(find(copy.render(), `value-${field}`));
    const opened = env.calls.filter((c) => c.fn === "openOverlay");
    expect(opened.map((c: any) => c.args[0].props)).toEqual([
      { view: "ticket.field-picker", ticket: "SHOP-41", field, base },
    ]);
  }
  for (const field of ["parent_id", "time_estimate", "time_logged", "agent", "frozen"])
    expect(find(copy.render(), `value-${field}`).calls.on_click).toBeUndefined();
  for (const field of ["branch_name", "base_branch"])
    expect(find(copy.render(), `value-${field}`).calls.on_click).toBeUndefined();
});

test("a branch and the epic's key are values, in the regular weight", async () => {
  read.u41.parent = { identifier: "SHOP-40", title: "Checkout", type: "epic" };
  const root = (await tab()).render();
  for (const field of ["branch_name", "base_branch", "parent_id"])
    expect(find(root, `value-${field}`).nodes[0].calls.font_weight).toEqual([400]);
});

test("nothing there is an input", async () => {
  const kinds: string[] = [];
  walk((await tab()).render(), (n) => kinds.push(n.kind));
  expect(kinds.filter((k) => /input|textarea/i.test(k))).toEqual([]);
});

test("a row is 32 px high, its label 104 px wide", async () => {
  const el = find((await tab()).render(), "prop-priority");
  expect(el.calls.min_h).toEqual([32]);
  expect(el.nodes[0].calls.w).toEqual([104]);
});

test("a closed ticket's fields are only read and say why", async () => {
  const root = (await tab("SHOP-49")).render();
  for (const f of ["assignee_user_id", "ticket_type", "priority", "labels", "conductor_id"]) {
    const v = find(root, `value-${f}`);
    expect(v.calls.on_click).toBeUndefined();
    expect(v.calls.tooltip).toEqual(["A closed ticket can no longer be edited."]);
  }
});

/** A ticket whose runner is off. */
async function runnerRow(ticket: any = {}, more: any[] = []) {
  setSystemTime(); // the reads wait by the clock
  activeSpace();
  world({
    jsonapi: {
      tickets: [
        { id: "t1", identifier: "SHOP-1", title: "x", state: "working", runner: "c1", ...ticket },
        ...more,
      ],
      runners: [RUNNERS[0]],
    },
  });
  await runners.load();
  env.shared["bakers.selected"] = "SHOP-1";
  const { properties } = await mountTicket();
  return texts(find(properties.render(), "prop-conductor_id"));
}

test("an offline runner says so, and that the ticket waits for it", async () => {
  expect(await runnerRow()).toEqual([
    "Runner",
    "cw-framework · acme-shop",
    "offline",
    "The ticket waits until it runs.",
  ]);
});

test("in review, frozen, blocked or closed: offline, but the ticket does not wait for it", async () => {
  const open = { id: "t2", identifier: "SHOP-2", title: "y", state: "working" };
  for (const [ticket, more] of [
    [{ state: "review" }, []],
    [{ frozen: true }, []],
    [{ blocked_by: ["t2"] }, [open]],
    [{ state: "done", closed: true }, []],
  ] as [any, any[]][]) {
    reset();
    resetMod();
    expect(await runnerRow(ticket, more)).toEqual([
      "Runner",
      "cw-framework · acme-shop",
      "offline",
    ]);
  }
});

test("a runner nobody can read is not called offline", async () => {
  expect(await runnerRow({ runner: "hidden" })).toEqual(["Runner", "Runner", "state not known"]);
});
