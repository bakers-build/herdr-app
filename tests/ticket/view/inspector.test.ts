// The Ticket panel's inspector as the web draws it (spec d6e75db0, web bakers-build next
// 5b8874c1): property rows from PANEL_PLACEMENT, Relations and Code collapsed with a summary.
import { beforeEach, expect, test } from "bun:test";
import { activeSpace, backend, read, resetMod } from "../../fixtures/shop";
import { click, env, find, flush, load, mount, reset, texts } from "../../harness";

const { PANEL_PLACEMENT }: any = await import("../../../mods/bakers/ticket/placement.js");

beforeEach(() => {
  reset();
  resetMod();
});

/** SHOP-41 with extra read fields for the length of fn. */
async function withRead<T>(extra: Record<string, unknown>, fn: () => Promise<T>) {
  const before = { ...read.u41 };
  Object.assign(read.u41, extra);
  try {
    return await fn();
  } finally {
    read.u41 = before;
  }
}

/** The panel on SHOP-41 (or `id`), with tool replies and JSON:API overrides. */
async function panel(extra: Record<string, unknown> = {}, id = "SHOP-41") {
  activeSpace();
  backend({ bakers_ticket_update: {}, bakers_ticket_classify: {}, ...extra });
  env.shared["bakers.selected"] = id;
  const Bakers = await load("bakers/main.js");
  const copy = mount(Bakers, { view: "ticket.context" });
  await flush();
  copy.render();
  await flush();
  return copy;
}

const USERS = [
  { id: "u-me", display_name: "Pascal Glass" },
  { id: "usr-kim", display_name: "Kim Lee" },
  { id: "usr-pat", display_name: "Pat Ray" },
];

test("the property rows are drawn from the placement's rows, without headings between them", async () => {
  const copy = await panel();
  const root = copy.render();
  const rows = PANEL_PLACEMENT["property-rows"].map((r: string) => r.split(" "));
  rows.forEach((fields: string[], i: number) => {
    const row = find(root, `prop-row-${i}`);
    expect(row).toBeDefined();
    const cells = row.nodes.map((n: any) => n.calls.id?.[0]);
    expect(cells).toEqual(fields.map((f) => `prop-${f}`));
  });
  expect(texts(find(root, "properties"))[0]).toBe("PROPERTIES");
  expect(texts(find(root, "properties")).filter((t) => /^[A-Z ]+$/.test(t))).toEqual([
    "PROPERTIES",
  ]);
});

test("each property shows its label and value; empty ones a muted None", async () => {
  await withRead(
    { assignee: "usr-kim", reviewers: ["usr-kim", "usr-pat"], time_logged: 5400 },
    async () => {
      const root = (await panel({ jsonapi: { users: USERS } })).render();
      const cell = (f: string) => texts(find(root, `prop-${f}`));
      expect(cell("assignee_user_id")).toEqual(["Assignee", "Kim Lee"]);
      expect(cell("reviewers")).toEqual(["Reviewers", "Kim Lee, Pat Ray"]);
      expect(cell("ticket_type")).toEqual(["Type", "bug"]);
      expect(cell("priority")).toEqual(["Priority", "Medium"]);
      expect(cell("labels")).toEqual(["Labels", "Question", "×", "checkout", "×", "+"]);
      expect(cell("conductor_id")).toEqual(["Runner", "studio-mac conductor"]);
      expect(cell("recipe")).toEqual(["Recipe", "matt"]);
      expect(cell("time_estimate")).toEqual(["Estimate", "8h"]);
      expect(cell("time_logged")).toEqual(["Spent", "1h 30m"]);
    },
  );
  const root = (await panel({}, "SHOP-56")).render();
  const none = find(find(root, "prop-assignee_user_id"), "value-assignee_user_id");
  expect(texts(none)).toEqual(["None"]);
  expect(none.calls.text_color).toEqual(["muted"]);
  expect(texts(find(root, "prop-time_logged"))).toEqual(["Spent", "None"]);
  expect(texts(find(root, "prop-priority"))).toEqual(["Priority", "None"]);
});

test("Relations is collapsed under a rule with its count; a click opens and closes it", async () => {
  const copy = await panel();
  let root = copy.render();
  const group = find(root, "group-relations");
  expect(group.calls.border_t).toEqual([1]);
  expect(texts(find(root, "relations-toggle"))).toEqual(["RELATIONS", "1 set"]);
  expect(find(root, "prop-parent_id")).toBeUndefined();
  click(find(root, "relations-toggle"));
  root = copy.render();
  expect(texts(find(root, "prop-parent_id"))).toEqual(["Parent", "None"]);
  expect(texts(find(root, "prop-blocked_by"))).toEqual(["Blocked by", "None"]);
  expect(texts(find(root, "prop-origin"))[0]).toBe("Origin");
  expect(texts(find(root, "prop-origin"))).toContain("https://support.example/cases/812");
  click(find(root, "relations-toggle"));
  expect(find(copy.render(), "prop-parent_id")).toBeUndefined();
});

test("Relations counts parent, blockers and origin that are set", async () => {
  await withRead({ parent: { identifier: "SHOP-7" }, blocked_by: ["u56"] }, async () => {
    const copy = await panel();
    expect(texts(find(copy.render(), "relations-toggle"))).toEqual(["RELATIONS", "3 set"]);
    click(find(copy.render(), "relations-toggle"));
    const root = copy.render();
    expect(texts(find(root, "prop-parent_id"))).toEqual(["Parent", "SHOP-7"]);
    expect(texts(find(root, "prop-blocked_by"))).toEqual(["Blocked by", "SHOP-56"]);
  });
  const none = await panel({}, "SHOP-56");
  expect(texts(find(none.render(), "relations-toggle"))).toEqual(["RELATIONS", "0 set"]);
});

test("Code is collapsed with branch · base; open it shows the read-only rows in mono", async () => {
  const copy = await panel();
  expect(texts(find(copy.render(), "code-toggle"))).toEqual([
    "CODE",
    "shop-41-checkout-empty-cart · main",
  ]);
  expect(find(copy.render(), "code-branch_name")).toBeUndefined();
  click(find(copy.render(), "code-toggle"));
  const root = copy.render();
  expect(texts(find(root, "code-branch_name"))).toEqual(["Branch", "shop-41-checkout-empty-cart"]);
  expect(texts(find(root, "code-base_branch"))).toEqual(["Base branch", "main"]);
  expect(find(root, "code-branch_name").calls.on_click).toBeUndefined();
});

test("Code without a branch shows only what is there; empty rows are hidden", async () => {
  await withRead({ branch_name: null }, async () => {
    const copy = await panel();
    expect(texts(find(copy.render(), "code-toggle"))).toEqual(["CODE", "main"]);
    click(find(copy.render(), "code-toggle"));
    const root = copy.render();
    expect(find(root, "code-branch_name")).toBeUndefined();
    expect(texts(find(root, "code-base_branch"))).toEqual(["Base branch", "main"]);
  });
});

test("the inspector column is 320 wide from a 760-wide panel on", async () => {
  const ctx: any = await import("../../../mods/bakers/ticket/view/context.js");
  expect(ctx.INSPECTOR_WIDTH).toBe(320);
  expect(ctx.INSPECTOR_BESIDE_MIN).toBe(760);
});
