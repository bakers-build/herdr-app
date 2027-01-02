// The tab Properties: one row per field in the boards' order, in three parts. A value one may choose
// opens its picker; nothing there is typed.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { RUNNERS, world } from "../../fixtures/runners";
import {
  activeSpace,
  backend,
  list,
  live,
  mountTicket,
  NOW,
  read,
  resetMod,
} from "../../fixtures/shop";
import { click, env, find, findText, flush, key, reset, texts, walk } from "../../harness";

const { PANEL_PLACEMENT }: any = await import("../../../mods/bakers/ticket/placement.js");
const { share }: any = await import("../../../mods/bakers/core/signal.js");
const { getStore }: any = await import("../../../mods/bakers/ticket/store.js");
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
    ["Estimate"], // typed: view/estimate-field.js
    ["Spent", "1h 30m"],
    ["Relations"],
    ["Blocked by", "None"],
    ["Blocks", "None"],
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
  const fields = [
    PANEL_PLACEMENT.properties,
    PANEL_PLACEMENT.relations,
    PANEL_PLACEMENT.run,
    PANEL_PLACEMENT.code,
  ].flat();
  const ids: string[] = [];
  walk(root, (n: any) => {
    const id = n?.calls?.id?.[0] ?? "";
    if (id.startsWith("prop-")) ids.push(id.slice(5));
  });
  expect(ids).toEqual(fields);
});

test("what a ticket does not have: a frame asks for it, else None, muted", async () => {
  const root = (await tab("SHOP-56")).render();
  const says = (text: string) =>
    drawn(root)
      .filter((r) => r[1] === text)
      .map((r) => r[0]);
  for (const label of ["Spent", "Agent", "Branch"]) expect(says("None")).toContain(label);
  for (const label of ["Assignee", "Reviewers", "Priority", "Epic"])
    expect(says("Select")).toContain(label);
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
    ["parent_id", null],
  ];
  for (const [field, base] of cases) {
    env.calls.length = 0;
    click(find(copy.render(), `value-${field}`));
    const opened = env.calls.filter((c) => c.fn === "openOverlay");
    expect(opened.map((c: any) => c.args[0].props)).toEqual([
      { view: "ticket.field-picker", ticket: "SHOP-41", field, base },
    ]);
  }
  for (const field of ["labels", "time_logged", "conductor_id", "agent", "recipe", "frozen"])
    expect(find(copy.render(), `value-${field}`).calls.on_click).toBeUndefined();
  for (const field of ["branch_name", "base_branch"])
    expect(find(copy.render(), `value-${field}`).calls.on_click).toBeUndefined();
});

const opened = () =>
  env.calls.filter((c) => c.fn === "openOverlay").map((c: any) => c.args[0].props);

test("a frame marks what can be changed: its value on one line, all of it as the tooltip", async () => {
  read.u41.parent = { identifier: "SHOP-40", title: "Checkout without an account", type: "epic" };
  const root = (await tab()).render();
  const framed = ["assignee_user_id", "reviewers", "ticket_type", "priority", "parent_id"];
  for (const f of framed) {
    const v = find(root, `value-${f}`);
    expect([v.calls.h, v.calls.border, v.calls.rounded]).toEqual([[28], [1], [7]]);
    expect(find(v, `open-${f}`)).toBeDefined(); // the arrow
  }
  expect(find(root, "value-parent_id").calls.tooltip).toEqual([
    "SHOP-40 Checkout without an account",
  ]);
  expect(find(root, "value-assignee_user_id").calls.tooltip).toBeUndefined(); // nobody yet
  for (const f of ["labels", "time_logged", "conductor_id", "recipe", "frozen"]) {
    expect(find(root, `value-${f}`).calls.border).toBeUndefined();
    expect(find(root, `open-${f}`)).toBeUndefined();
  }
});

test("labels stand as chips, each cut at the column with its name as the tooltip, and a + for more", async () => {
  const copy = await tab();
  const chip = find(copy.render(), "chip-checkout");
  expect(chip.calls.tooltip).toEqual(["checkout"]);
  expect(chip.calls.max_w_full).toBeDefined();
  const add = find(copy.render(), "add-labels");
  expect(add.calls.size).toEqual([22]);
  expect(add.calls.tooltip).toEqual(["Add label"]);
  env.calls.length = 0;
  click(add);
  expect(opened()).toEqual([
    {
      view: "ticket.field-picker",
      ticket: "SHOP-41",
      field: "labels",
      base: ["Question", "checkout"],
    },
  ]);
});

/** The rows the mark is on. */
function marked(root: any) {
  const on: string[] = [];
  walk(root, (n: any) => {
    const id = n?.calls?.id?.[0] ?? "";
    if (id.startsWith("prop-") && n.calls.bg?.[0] === "selected") on.push(id.slice(5));
  });
  return on;
}

test("Up and Down go through what can be changed, Enter opens it, and another ticket begins anew", async () => {
  const copy = await tab();
  const press = (k: string) => key(copy.render(), k);
  expect(marked(copy.render())).toEqual([]);
  env.calls.length = 0;
  press("enter"); // no mark: nothing
  expect(opened()).toEqual([]);
  press("down");
  expect(marked(copy.render())).toEqual(["assignee_user_id"]);
  press("down");
  press("enter");
  expect(opened().map((p: any) => p.field)).toEqual(["reviewers"]);
  for (let i = 0; i < 3; i++) press("down");
  expect(marked(copy.render())).toEqual(["labels"]);
  press("enter");
  expect(opened().at(-1).field).toBe("labels");
  press("up");
  expect(marked(copy.render())).toEqual(["priority"]);
  for (let i = 0; i < 9; i++) press("up");
  expect(marked(copy.render())).toEqual(["assignee_user_id"]);
  share("bakers.selected", "SHOP-56");
  await flush();
  expect(marked(copy.render())).toEqual([]);
});

test("the row the keys reach is scrolled to", async () => {
  const copy = await tab();
  env.scrolls.length = 0;
  key(copy.render(), "down");
  key(copy.render(), "down");
  expect(env.scrolls).toEqual([0, 1]);
});

test("a branch and the epic's key are values, in the regular weight", async () => {
  read.u41.parent = { identifier: "SHOP-40", title: "Checkout", type: "epic" };
  const root = (await tab()).render();
  for (const [field, text] of [
    ["branch_name", "shop-41-checkout-empty-cart"],
    ["base_branch", "main"],
    ["parent_id", "SHOP-40"],
  ])
    expect(findText(find(root, `value-${field}`), text).calls.font_weight).toEqual([400]);
});

test("only the estimate is an input", async () => {
  const kinds: string[] = [];
  const root = (await tab()).render();
  walk(root, (n) => kinds.push(n.kind));
  expect(kinds.filter((k) => /input|textarea/i.test(k))).toEqual(["Input"]);
  walk(find(root, "value-time_estimate"), (n) => kinds.push(n.kind));
  expect(kinds.filter((k) => k === "Input")).toHaveLength(2);
});

test("a row is 32 px high, its label 104 px wide", async () => {
  const el = find((await tab()).render(), "prop-priority");
  expect(el.calls.min_h).toEqual([32]);
  expect(el.nodes[0].calls.w).toEqual([104]);
});

test("a closed ticket's fields are only read and say why", async () => {
  const root = (await tab("SHOP-49")).render();
  for (const f of ["assignee_user_id", "ticket_type", "priority", "labels", "parent_id"]) {
    const v = find(root, `value-${f}`);
    expect(v.calls.on_click).toBeUndefined();
    expect(v.calls.tooltip).toEqual(["A closed ticket can no longer be edited."]);
    expect(v.calls.border).toBeUndefined();
  }
  expect(find(root, "add-labels")).toBeUndefined();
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

const RELATED = {
  jsonapi: {
    users: USERS,
    tickets: [
      ...list,
      { id: "u70", identifier: "SHOP-70", title: "Paid twice", state: "done", closed: true },
      { id: "u71", identifier: "SHOP-71", title: "Ship it", state: "review", blocked_by: ["u41"] },
    ],
  },
};

test("what blocks a ticket and what it blocks: identifier, title and state, a click opens it", async () => {
  read.u41.blocked_by = ["u56", "u70"];
  const copy = await tab("SHOP-41", RELATED);
  const root = copy.render();
  expect(drawn(root)).toContainEqual([
    "Blocked by",
    "SHOP-56",
    "Show delivery date on the product page",
    "plan",
    "SHOP-70",
    "Paid twice",
    "done",
  ]);
  expect(drawn(root)).toContainEqual(["Blocks", "SHOP-71", "Ship it", "review"]);
  const open = find(root, "related-blocked_by-u56");
  const done = find(root, "related-blocked_by-u70");
  expect(open.calls.text_color).toBeUndefined();
  expect(done.calls.text_color).toEqual(["muted"]);
  const title = findText(open, "Show delivery date on the product page");
  expect([title.calls.truncate !== undefined, title.calls.min_w]).toEqual([true, [0]]);
  expect(open.calls.tooltip).toEqual(["Show delivery date on the product page"]);
  click(find(root, "related-blocks-u71"));
  expect(env.shared["bakers.selected"]).toBe("SHOP-71");
});

test("one that may not be read says so and opens nothing", async () => {
  read.u41.blocked_by = ["secret"];
  const root = (await tab()).render();
  expect(drawn(root)).toContainEqual(["Blocked by", "A ticket you may not see"]);
  expect(find(root, "related-blocked_by-secret").calls.on_click).toBeUndefined();
});

test("a + at Blocked by opens its picker; Blocks has none, and a closed ticket neither", async () => {
  read.u41.blocked_by = ["u56"];
  const root = (await tab()).render();
  expect(find(root, "add-blocks")).toBeUndefined();
  env.calls.length = 0;
  const add = find(root, "add-blocked_by");
  expect(add.calls.tooltip).toEqual(["Add a ticket that blocks this one"]);
  click(add);
  expect(opened()).toEqual([
    { view: "ticket.field-picker", ticket: "SHOP-41", field: "blocked_by", base: ["SHOP-56"] },
  ]);
  expect(find((await tab("SHOP-49")).render(), "add-blocked_by")).toBeUndefined();
});

test("the keyboard goes through the related tickets and the +, and Enter opens the one it is on", async () => {
  read.u41.blocked_by = ["secret", "u56"];
  const copy = await tab("SHOP-41", RELATED);
  const press = (k: string) => key(copy.render(), k);
  for (let i = 0; i < 8; i++) press("down"); // behind the seven fields
  expect(copy.inner.cursor.at).toBe("blocked_by-u56"); // not the one that opens nothing
  expect(find(copy.render(), "related-blocked_by-u56").calls.bg).toEqual(["selected"]);
  press("down");
  expect(copy.inner.cursor.at).toBe("blocked_by");
  press("down");
  expect(copy.inner.cursor.at).toBe("blocks-u71");
  press("down"); // the last one
  press("enter");
  expect(env.shared["bakers.selected"]).toBe("SHOP-71");
});

test("why it is not known what it blocks stands at Blocks", async () => {
  const copy = await tab();
  const store = getStore();
  store.cached("SHOP-41").ticket.blocksError = "HTTP 500";
  const row = find(copy.render(), "prop-blocks");
  expect(texts(row)).toEqual(["Blocks", "HTTP 500"]);
});

test("a label stands beside the first line of its value, however many lines that has", async () => {
  const { property, chip } = await import("../../../mods/bakers/ui/components/property.js");
  const labels = Array.from({ length: 20 }, (_, i) => chip(`label ${i}`));
  const line: any = property("labels", "Labels", labels, { look: "chips", onAdd: () => {} });
  expect(line.calls.items_start).toBeDefined();
  expect(line.calls.items_center).toBeUndefined();
});

test("until it is known what it blocks, Blocks says that it loads", async () => {
  const copy = await tab();
  delete getStore().cached("SHOP-41").ticket.blocks;
  expect(texts(find(copy.render(), "prop-blocks"))).toEqual(["Blocks", "Loading…"]);
});
