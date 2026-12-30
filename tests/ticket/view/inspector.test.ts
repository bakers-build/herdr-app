// The Ticket panel's inspector as the web draws it (spec d6e75db0, web bakers-build next
// 5b8874c1): property rows from PANEL_PLACEMENT, Relations and Code collapsed with a summary.
import { beforeEach, expect, test } from "bun:test";
import { activeSpace, backend, read, resetMod } from "../../fixtures/shop";
import {
  click,
  cx,
  env,
  fetched,
  find,
  fireTimers,
  flush,
  key,
  load,
  mount,
  reset,
  texts,
  tools,
  walk,
} from "../../harness";

const { PANEL_PLACEMENT }: any = await import("../../../mods/bakers/ticket/placement.js");
const { publishNote }: any = await import("../../../mods/bakers/ticket/fields.js");
const { share, version }: any = await import("../../../mods/bakers/core/signal.js");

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
    const cells = row.nodes.flatMap((line: any) => line.nodes.map((n: any) => n.calls.id?.[0]));
    expect(cells).toEqual(fields.map((f) => `prop-${f}`));
  });
  expect(texts(find(root, "properties"))[0]).toBe("PROPERTIES");
  expect(texts(find(root, "properties")).filter((t) => /^[A-Z ]+$/.test(t))).toEqual([
    "PROPERTIES",
  ]);
});

test("a multi-value property takes a line of its own, full width; single ones share theirs", async () => {
  const root = (await panel()).render();
  const lines = (i: number) =>
    find(root, `prop-row-${i}`).nodes.map((line: any) =>
      line.nodes.map((n: any) => n.calls.id?.[0]),
    );
  expect(lines(0)).toEqual([["prop-assignee_user_id"], ["prop-reviewers"]]);
  expect(lines(1)).toEqual([["prop-ticket_type", "prop-priority"], ["prop-labels"]]);
  expect(lines(2)).toEqual([["prop-conductor_id", "prop-recipe"]]);
  expect(lines(3)).toEqual([["prop-time_estimate", "prop-time_logged"]]);
  for (const f of ["reviewers", "labels"])
    expect(find(root, `prop-${f}`).calls.w_full).toBeTruthy();
  expect(find(root, "prop-ticket_type").calls.w_full).toBeUndefined();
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
      expect(cell("conductor_id")).toEqual(["Runner", "studio-mac runner", "Open"]);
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

// --- Task 14: the pickers; each pick saves at once -----------------------------------------

const MEMBERS = {
  bakers_project_read: { uuid: "p1", teams: ["tm1"] },
  bakers_team_members: {
    members: [
      { uuid: "usr-pat", name: "pat", full_name: "Pat Ray" },
      { uuid: "usr-kim", name: "kim", full_name: "Kim Lee" },
    ],
    next_offset: null,
  },
};
const WRITE_TOOLS = ["bakers_ticket_update", "bakers_ticket_classify"];
const sent = () => tools().filter(([t]) => WRITE_TOOLS.includes(t));
const closed = () => env.calls.some((c) => c.fn === "closeOverlay");
const opened = () =>
  env.calls.filter((c) => c.fn === "openOverlay").map((c: any) => c.args[0].props);

/** The field picker on SHOP-41 as Herdr mounts its popup copy. */
async function picker(props: Record<string, unknown>, extra: Record<string, unknown> = {}) {
  activeSpace();
  backend({ bakers_ticket_update: {}, bakers_ticket_classify: {}, ...MEMBERS, ...extra });
  const Bakers = await load("bakers/main.js");
  const copy = mount(Bakers, {
    overlay: "overlay-7",
    view: "ticket.field-picker",
    ticket: "SHOP-41",
    ...props,
  });
  await flush();
  env.calls.length = 0;
  return copy;
}

const rows = (copy: any) => copy.inner.items().map((i: any) => i.label);
const current = (copy: any) =>
  copy.inner
    .items()
    .filter((i: any) => i.current)
    .map((i: any) => i.label);
const choose = async (copy: any, label: string) => {
  const it = copy.inner.items().find((i: any) => i.label === label);
  if (!it) throw new Error(`no row ${label}`);
  it.choose(cx());
  await flush();
};

test("a click on a property opens its picker with the value shown", async () => {
  await withRead({ assignee: "usr-kim", reviewers: ["usr-kim"] }, async () => {
    const copy = await panel({ jsonapi: { users: USERS } });
    const cases: [string, unknown][] = [
      ["assignee_user_id", "usr-kim"],
      ["reviewers", ["usr-kim"]],
      ["ticket_type", "bug"],
      ["priority", 2],
      ["conductor_id", "c1"],
      ["recipe", "matt"],
    ];
    for (const [field, base] of cases) {
      env.calls.length = 0;
      click(find(copy.render(), `value-${field}`));
      expect(opened()).toEqual([{ view: "ticket.field-picker", ticket: "SHOP-41", field, base }]);
    }
    env.calls.length = 0;
    click(find(copy.render(), "label-add"));
    expect(opened()).toEqual([
      {
        view: "ticket.field-picker",
        ticket: "SHOP-41",
        field: "labels",
        base: ["Question", "checkout"],
      },
    ]);
    click(find(copy.render(), "relations-toggle"));
    for (const [field, base] of [
      ["parent_id", null],
      ["blocked_by", []],
    ] as [string, unknown][]) {
      env.calls.length = 0;
      click(find(copy.render(), `value-${field}`));
      expect(opened()).toEqual([{ view: "ticket.field-picker", ticket: "SHOP-41", field, base }]);
    }
    // Spent is read-only
    expect(find(copy.render(), "value-time_logged").calls.on_click).toBeUndefined();
  });
});

test("Assignee: the project's members with Unassigned; a pick saves at once and closes", async () => {
  const copy = await picker({ field: "assignee_user_id", base: null });
  expect(rows(copy)).toEqual(["Unassigned", "Kim Lee", "Pat Ray"]);
  expect(current(copy)).toEqual(["Unassigned"]);
  await choose(copy, "Kim Lee");
  expect(sent()).toEqual([["bakers_ticket_update", { ticket: "SHOP-41", assignee: "usr-kim" }]]);
  expect(closed()).toBe(true);
  expect(env.shared["bakers.fieldNote"]).toMatchObject({
    ticket: "SHOP-41",
    field: "assignee_user_id",
    text: "Saved",
    error: false,
  });
});

test("Assignee: Unassigned clears it", async () => {
  await withRead({ assignee: "usr-kim" }, async () => {
    const copy = await picker(
      { field: "assignee_user_id", base: "usr-kim" },
      { jsonapi: { users: USERS } },
    );
    expect(current(copy)).toEqual(["Kim Lee"]);
    await choose(copy, "Unassigned");
    expect(sent()).toEqual([["bakers_ticket_update", { ticket: "SHOP-41", assignee: "" }]]);
  });
});

test("Reviewers: a search, the current ones marked; toggles add and remove and the picker stays open", async () => {
  await withRead({ reviewers: ["usr-kim"] }, async () => {
    const copy = await picker(
      { field: "reviewers", base: ["usr-kim"] },
      { jsonapi: { users: USERS } },
    );
    expect(rows(copy)).toEqual(["No reviewers", "Kim Lee", "Pat Ray"]);
    expect(current(copy)).toEqual(["Kim Lee"]);
    copy.inner.input.type("pa");
    expect(rows(copy)).toEqual(["Pat Ray"]);
    copy.inner.input.type("");
    await choose(copy, "Pat Ray");
    expect(sent()).toEqual([
      ["bakers_ticket_update", { ticket: "SHOP-41", reviewers_add: ["usr-pat"] }],
    ]);
    expect(closed()).toBe(false);
    expect(current(copy)).toEqual(["Kim Lee", "Pat Ray"]);
    read.u41.reviewers = ["usr-kim", "usr-pat"];
    env.calls.length = 0;
    await choose(copy, "Kim Lee");
    expect(sent()).toEqual([
      ["bakers_ticket_update", { ticket: "SHOP-41", reviewers_remove: ["usr-kim"] }],
    ]);
    expect(closed()).toBe(false);
    read.u41.reviewers = ["usr-pat"];
    env.calls.length = 0;
    await choose(copy, "No reviewers");
    expect(sent()).toEqual([
      ["bakers_ticket_update", { ticket: "SHOP-41", reviewers_remove: ["usr-pat"] }],
    ]);
    expect(current(copy)).toEqual(["No reviewers"]);
  });
});

test("Runner: the project's runners, no clear row (the tool cannot clear it)", async () => {
  const copy = await picker(
    { field: "conductor_id", base: "c1" },
    {
      jsonapi: {
        runners: [
          { id: "c1", label: "studio-mac runner" },
          { id: "c2", label: "vps" },
        ],
      },
    },
  );
  expect(rows(copy)).toEqual(["studio-mac runner", "vps"]);
  expect(current(copy)).toEqual(["studio-mac runner"]);
  await choose(copy, "vps");
  expect(sent()).toEqual([["bakers_ticket_update", { ticket: "SHOP-41", conductor: "c2" }]]);
  expect(closed()).toBe(true);
});

test("Priority: High, Medium, Low and No priority", async () => {
  const copy = await picker({ field: "priority", base: 2 });
  expect(rows(copy)).toEqual(["No priority", "High", "Medium", "Low"]);
  expect(current(copy)).toEqual(["Medium"]);
  await choose(copy, "High");
  expect(sent()).toEqual([["bakers_ticket_update", { ticket: "SHOP-41", priority: 1 }]]);
  const again = await picker({ field: "priority", base: 2 });
  await choose(again, "No priority");
  expect(sent()).toEqual([["bakers_ticket_update", { ticket: "SHOP-41", priority: 0 }]]);
});

test("Type and Recipe: their names, no clear row (the tool cannot clear them)", async () => {
  const type = await picker({ field: "ticket_type", base: "bug" });
  expect(rows(type)).toEqual(["feature", "bug", "chore", "deployment", "verification"]);
  expect(current(type)).toEqual(["bug"]);
  await choose(type, "feature");
  expect(sent()).toEqual([["bakers_ticket_classify", { ticket: "SHOP-41", type: "feature" }]]);
  const recipe = await picker({ field: "recipe", base: "matt" });
  expect(rows(recipe)).toEqual(["superpowers", "matt", "deploy-and-release", "verify"]);
  await choose(recipe, "verify");
  expect(sent()).toEqual([["bakers_ticket_classify", { ticket: "SHOP-41", recipe: "verify" }]]);
});

test("Labels: the workspace's labels only, the ticket's marked; toggles add and remove; the filter only filters", async () => {
  const copy = await picker(
    { field: "labels", base: ["Question", "checkout"] },
    { jsonapi: { catalog: { labels: ["auto", "idea", "Question", "checkout"] } } },
  );
  expect(rows(copy)).toEqual(["No labels", "auto", "checkout", "idea", "Question"]);
  expect(current(copy)).toEqual(["checkout", "Question"]);
  copy.inner.input.type("QUE");
  expect(rows(copy)).toEqual(["Question"]);
  copy.inner.input.type("brand-new");
  copy.inner.input.submit();
  await flush();
  expect(sent()).toEqual([]);
  copy.inner.input.type("");
  await choose(copy, "idea");
  expect(sent()).toEqual([["bakers_ticket_update", { ticket: "SHOP-41", labels_add: ["idea"] }]]);
  expect(closed()).toBe(false);
});

test("Labels: No labels removes them all", async () => {
  const copy = await picker(
    { field: "labels", base: ["Question", "checkout"] },
    { jsonapi: { catalog: { labels: ["Question", "checkout"] } } },
  );
  await choose(copy, "No labels");
  expect(sent()).toEqual([
    ["bakers_ticket_update", { ticket: "SHOP-41", labels_remove: ["Question", "checkout"] }],
  ]);
});

test("Parent: open tickets of the project by search, not closed and not itself; No parent clears", async () => {
  const copy = await picker({ field: "parent_id", base: null });
  expect(rows(copy)).toContain("SHOP-56 · Show delivery date on the product page");
  expect(rows(copy)[0]).toBe("No parent");
  expect(rows(copy).some((r: string) => r.startsWith("SHOP-41 "))).toBe(false);
  expect(rows(copy).some((r: string) => r.startsWith("SHOP-49 "))).toBe(false);
  copy.inner.input.type("delivery");
  await flush();
  expect(rows(copy)).toEqual(["SHOP-56 · Show delivery date on the product page"]);
  copy.inner.input.type("");
  await flush();
  await choose(copy, "SHOP-56 · Show delivery date on the product page");
  expect(sent()).toEqual([["bakers_ticket_update", { ticket: "SHOP-41", parent: "SHOP-56" }]]);
  expect(closed()).toBe(true);
  await withRead({ parent: { identifier: "SHOP-56" } }, async () => {
    const again = await picker({ field: "parent_id", base: "SHOP-56" });
    await choose(again, "No parent");
    expect(sent()).toEqual([["bakers_ticket_update", { ticket: "SHOP-41", parent: "" }]]);
  });
});

test("Blocked by: a multi pick over the same search; add, remove, Nothing blocking", async () => {
  await withRead({ blocked_by: ["u57"] }, async () => {
    const copy = await picker({ field: "blocked_by", base: ["SHOP-57"] });
    expect(rows(copy)[0]).toBe("Nothing blocking");
    expect(current(copy)).toEqual(["SHOP-57 · Q one"]);
    await choose(copy, "SHOP-58 · W one");
    expect(sent()).toEqual([
      ["bakers_ticket_update", { ticket: "SHOP-41", blocked_by_add: ["SHOP-58"] }],
    ]);
    expect(closed()).toBe(false);
    read.u41.blocked_by = ["u57", "u58"];
    env.calls.length = 0;
    await choose(copy, "SHOP-57 · Q one");
    expect(sent()).toEqual([
      ["bakers_ticket_update", { ticket: "SHOP-41", blocked_by_remove: ["SHOP-57"] }],
    ]);
    read.u41.blocked_by = ["u58"];
    env.calls.length = 0;
    await choose(copy, "Nothing blocking");
    expect(sent()).toEqual([
      ["bakers_ticket_update", { ticket: "SHOP-41", blocked_by_remove: ["SHOP-58"] }],
    ]);
  });
});

test("a picker keeps Up, Down, Enter and Esc: Enter in the search picks the hot row", async () => {
  const copy = await picker({ field: "assignee_user_id", base: null });
  key(copy.render(), "down");
  copy.inner.input.submit();
  await flush();
  expect(sent()).toEqual([["bakers_ticket_update", { ticket: "SHOP-41", assignee: "usr-kim" }]]);
  const other = await picker({ field: "priority", base: 2 });
  key(other.render(), "down");
  key(other.render(), "enter");
  await flush();
  expect(sent()).toEqual([["bakers_ticket_update", { ticket: "SHOP-41", priority: 1 }]]);
  const esc = await picker({ field: "priority", base: 2 });
  key(esc.render(), "escape");
  await flush();
  expect(closed()).toBe(true);
  expect(sent()).toEqual([]);
});

test("after a save the field says Saved; a refused save shows the server's words there", async () => {
  const copy = await panel();
  share("bakers.fieldNote", {
    ticket: "SHOP-41",
    field: "priority",
    text: "Saved",
    error: false,
    at: Date.now(),
  });
  await flush();
  const note = find(copy.render(), "note-priority");
  expect(texts(note)).toEqual(["Saved"]);
  expect(note.calls.text_color).toEqual(["muted"]);
  share("bakers.fieldNote", {
    ticket: "SHOP-41",
    field: "priority",
    text: "No.",
    error: true,
    at: Date.now() + 1,
  });
  await flush();
  expect(find(copy.render(), "note-priority").calls.text_color).toEqual(["blocked"]);
  // another ticket's note is not drawn here
  share("bakers.fieldNote", {
    ticket: "SHOP-56",
    field: "priority",
    text: "Saved",
    error: false,
    at: Date.now() + 2,
  });
  await flush();
  expect(find(copy.render(), "note-priority")).toBeUndefined();
});

test("a refused write puts the server's message at the field", async () => {
  const copy = await picker(
    { field: "priority", base: 2 },
    { bakers_ticket_update: new Error("Priority is locked.") },
  );
  await choose(copy, "High");
  expect(env.shared["bakers.fieldNote"]).toMatchObject({
    field: "priority",
    text: "Priority is locked.",
    error: true,
  });
});

test("a save of a Relations field opens Relations", async () => {
  const copy = await panel();
  expect(find(copy.render(), "prop-parent_id")).toBeUndefined();
  share("bakers.fieldNote", {
    ticket: "SHOP-41",
    field: "parent_id",
    text: "Saved",
    error: false,
    at: Date.now(),
  });
  await flush();
  expect(texts(find(copy.render(), "note-parent_id"))).toEqual(["Saved"]);
});

// --- Task 15: Estimate and Origin edited in place -------------------------------------------

const { parseEstimate }: any = await import("../../../mods/bakers/ticket/form/edit.js");

test("parseEstimate reads 4 (hours), 4:30 (H:MM) and 8h 30m, 45m, 2h; empty is 0", () => {
  expect(parseEstimate("4")).toBe(14400);
  expect(parseEstimate("4:30")).toBe(16200);
  expect(parseEstimate("0:45")).toBe(2700);
  expect(parseEstimate("8h 30m")).toBe(30600);
  expect(parseEstimate("45m")).toBe(2700);
  expect(parseEstimate("2h")).toBe(7200);
  expect(parseEstimate(" ")).toBe(0);
  for (const bad of ["soon", "4:75", "4:3", "4.5", ":30", "h"])
    expect(parseEstimate(bad)).toBe(null);
});

/** SHOP-41's panel with the field turned into its input. */
async function editing(field: string, extra: Record<string, unknown> = {}) {
  const copy = await panel(extra);
  // a note of a relation's save left by an earlier panel opens Relations already
  if (field === "origin" && !find(copy.render(), "prop-origin"))
    click(find(copy.render(), "relations-toggle"));
  click(find(copy.render(), `value-${field}`));
  env.calls.length = 0;
  return copy;
}

test("Estimate: a click turns it into an input; Enter saves 4 as four hours and says Saved", async () => {
  const copy = await editing("time_estimate");
  const input = copy.inner.inline.input;
  expect(find(copy.render(), "inline-time_estimate")).toBeDefined();
  expect(input.value()).toBe("8h");
  expect(input.focused).toBe(true);
  input.type("4");
  input.submit();
  await flush();
  expect(sent()).toEqual([["bakers_ticket_update", { ticket: "SHOP-41", time_estimate: 14400 }]]);
  const root = copy.render();
  expect(find(root, "inline-time_estimate")).toBeUndefined();
  expect(texts(find(root, "note-time_estimate"))).toEqual(["Saved"]);
});

test("Estimate: 4:30 and leaving the field save; an empty one clears it", async () => {
  const copy = await editing("time_estimate");
  copy.inner.inline.input.type("4:30");
  copy.inner.inline.input.handlers.blur({}, cx());
  await flush();
  expect(sent()).toEqual([["bakers_ticket_update", { ticket: "SHOP-41", time_estimate: 16200 }]]);
  const other = await editing("time_estimate");
  other.inner.inline.input.type("");
  other.inner.inline.input.submit();
  await flush();
  expect(sent()).toEqual([["bakers_ticket_update", { ticket: "SHOP-41", time_estimate: 0 }]]);
});

test("Estimate: an unreadable text says how to write it at the field and writes nothing", async () => {
  const copy = await editing("time_estimate");
  copy.inner.inline.input.type("soon");
  copy.inner.inline.input.submit();
  await flush();
  expect(sent()).toEqual([]);
  const root = copy.render();
  expect(find(root, "inline-time_estimate")).toBeDefined();
  expect(texts(find(root, "inline-error-time_estimate"))).toEqual([
    "Write the estimate like 4, 4:30 or 8h 30m.",
  ]);
});

test("Esc cancels the edit; leaving the field afterwards saves nothing; keys go to the input", async () => {
  const copy = await editing("time_estimate");
  const input = copy.inner.inline.input;
  input.type("2h");
  key(copy.render(), "x");
  key(copy.render(), "e");
  expect(opened()).toEqual([]);
  key(copy.render(), "escape");
  input.handlers.blur({}, cx());
  await flush();
  expect(sent()).toEqual([]);
  expect(find(copy.render(), "inline-time_estimate")).toBeUndefined();
  expect(texts(find(copy.render(), "prop-time_estimate"))).toEqual(["Estimate", "8h"]);
});

test("an unchanged value closes the input without a write", async () => {
  const copy = await editing("time_estimate");
  copy.inner.inline.input.submit();
  await flush();
  expect(sent()).toEqual([]);
  expect(find(copy.render(), "inline-time_estimate")).toBeUndefined();
});

test("Origin: edited in place; a full http(s) URL saves, anything else says so, empty clears", async () => {
  const copy = await editing("origin");
  const input = copy.inner.inline.input;
  expect(input.value()).toBe("https://support.example/cases/812");
  input.type("support ticket 9");
  input.submit();
  await flush();
  expect(sent()).toEqual([]);
  expect(texts(find(copy.render(), "inline-error-origin"))).toEqual([
    "Enter a full http or https URL.",
  ]);
  input.type("https://support.example/cases/900");
  input.submit();
  await flush();
  expect(sent()).toEqual([
    ["bakers_ticket_update", { ticket: "SHOP-41", origin: "https://support.example/cases/900" }],
  ]);
  const other = await editing("origin");
  other.inner.inline.input.type("");
  other.inner.inline.input.submit();
  await flush();
  expect(sent()).toEqual([["bakers_ticket_update", { ticket: "SHOP-41", origin: "" }]]);
});

// --- Task 16: a change made meanwhile is not overwritten (R10); a closed ticket (AC12) ---------

const CONFLICT_TEXT = "Someone changed this meanwhile. The page shows their value.";

test("a pick on a value changed meanwhile writes nothing, says so at the field and re-reads", async () => {
  await withRead({ priority: 3 }, async () => {
    const copy = await picker({ field: "priority", base: 2 });
    await choose(copy, "High");
    expect(sent()).toEqual([]);
    expect(env.shared["bakers.fieldNote"]).toMatchObject({
      ticket: "SHOP-41",
      field: "priority",
      text: CONFLICT_TEXT,
      error: true,
    });
    expect(closed()).toBe(true);
    await (await import("../../../mods/bakers/ticket/store.js")).serveRequested(); // as the window task does
    expect(fetched().some((u) => u.includes("/bb_ticket/bb_ticket/u41?"))).toBe(true);
  });
});

test("a list toggle on a list changed meanwhile writes nothing and closes the picker", async () => {
  await withRead({ reviewers: ["usr-kim"] }, async () => {
    const copy = await picker({ field: "reviewers", base: [] }, { jsonapi: { users: USERS } });
    await choose(copy, "Pat Ray");
    expect(sent()).toEqual([]);
    expect(env.shared["bakers.fieldNote"]).toMatchObject({
      field: "reviewers",
      text: CONFLICT_TEXT,
    });
    expect(closed()).toBe(true);
  });
});

test("an estimate changed meanwhile is not overwritten; the panel shows why and the new value", async () => {
  const copy = await editing("time_estimate");
  copy.inner.inline.input.type("4");
  read.u41.time_estimate = 3600;
  try {
    copy.inner.inline.input.submit();
    await flush();
    expect(sent()).toEqual([]);
    const root = copy.render();
    expect(texts(find(root, "note-time_estimate"))).toEqual([CONFLICT_TEXT]);
    expect(texts(find(root, "value-time_estimate"))).toEqual(["1h"]);
  } finally {
    read.u41.time_estimate = 28800;
  }
});

const rules: any = await import("../../../mods/bakers/ticket/rules.js");

test("fieldEditable: open, all; done or cancelled, only Estimate and Origin; closed otherwise, none", () => {
  const fields = [...PANEL_PLACEMENT.properties, ...PANEL_PLACEMENT.relations].filter(
    (f: string) => f !== "time_logged",
  );
  const editable = (tk: any) => fields.filter((f: string) => rules.fieldEditable(tk, f) === null);
  expect(editable({ state: "working", closed: false })).toEqual(fields);
  expect(editable({ state: "done", closed: true })).toEqual(["time_estimate", "origin"]);
  expect(editable({ state: "cancelled", closed: true })).toEqual(["time_estimate", "origin"]);
  expect(editable({ state: "working", closed: true })).toEqual([]);
  expect(rules.fieldEditable({ state: "done", closed: true }, "priority")).toBe(
    "A closed ticket can no longer be edited.",
  );
  expect(rules.CLOSED_FIELD_REASON).toBe("A closed ticket can no longer be edited.");
});

test("a done ticket: Estimate and Origin edit in place; the other rows are read-only with the reason", async () => {
  const copy = await panel({}, "SHOP-49");
  click(find(copy.render(), "relations-toggle"));
  const root = copy.render();
  for (const f of [
    "assignee_user_id",
    "reviewers",
    "ticket_type",
    "priority",
    "conductor_id",
    "recipe",
    "parent_id",
    "blocked_by",
  ]) {
    const v = find(root, `value-${f}`);
    expect(v.calls.on_click).toBeUndefined();
    expect(v.calls.tooltip).toEqual(["A closed ticket can no longer be edited."]);
  }
  expect(find(root, "label-add")).toBeUndefined();
  expect(find(root, "value-labels").calls.tooltip).toEqual([
    "A closed ticket can no longer be edited.",
  ]);
  click(find(root, "value-time_estimate"));
  expect(find(copy.render(), "inline-time_estimate")).toBeDefined();
  copy.inner.inline.cancel();
  click(find(copy.render(), "value-origin"));
  expect(find(copy.render(), "inline-origin")).toBeDefined();
});

test("a closed ticket in another state edits nothing", async () => {
  const { list } = await import("../../fixtures/shop");
  const tickets = list.map((t: any) => (t.id === "u41" ? { ...t, closed: true } : t));
  const copy = await panel({ jsonapi: { tickets } });
  const root = copy.render();
  for (const f of ["priority", "time_estimate"]) {
    expect(find(root, `value-${f}`).calls.on_click).toBeUndefined();
    expect(find(root, `value-${f}`).calls.tooltip).toEqual([
      "A closed ticket can no longer be edited.",
    ]);
  }
  expect(find(root, "label-add")).toBeUndefined();
  expect(find(root, "label-x-checkout")).toBeUndefined();
});

// --- Review findings -----------------------------------------------------------------------

/** A note of a save as ticket/fields.js publishes it, made now. */
const noteNow = (field: string, text = "Saved", error = false, ticket = "SHOP-41") => ({
  ticket,
  field,
  text,
  error,
  at: Date.now(),
});

/** The tickets read again, taken up by the panel. */
async function refreshed() {
  const { refresh }: any = await import("../../../mods/bakers/ticket/store.js");
  await refresh();
  await flush();
}

test("Relations closed after a save's note opened it stays closed on the next refresh", async () => {
  const copy = await panel();
  share("bakers.fieldNote", noteNow("parent_id"));
  await flush();
  expect(find(copy.render(), "prop-parent_id")).toBeDefined();
  click(find(copy.render(), "relations-toggle"));
  expect(find(copy.render(), "prop-parent_id")).toBeUndefined();
  await refreshed();
  expect(find(copy.render(), "prop-parent_id")).toBeUndefined();
});

test("a click on Origin while Estimate is edited saves the typed estimate first, then edits Origin", async () => {
  const copy = await editing("time_estimate");
  click(find(copy.render(), "relations-toggle"));
  copy.inner.inline.input.type("4");
  click(find(copy.render(), "value-origin"));
  await flush();
  expect(sent()).toEqual([["bakers_ticket_update", { ticket: "SHOP-41", time_estimate: 14400 }]]);
  expect(copy.inner.inline.open?.field).toBe("origin");
  expect(copy.inner.inline.input.value()).toBe("https://support.example/cases/812");
});

test("an unreadable estimate keeps its input and its error when Origin is clicked", async () => {
  const copy = await editing("time_estimate");
  click(find(copy.render(), "relations-toggle"));
  copy.inner.inline.input.type("soon");
  click(find(copy.render(), "value-origin"));
  await flush();
  expect(sent()).toEqual([]);
  expect(copy.inner.inline.open?.field).toBe("time_estimate");
  expect(copy.inner.inline.input.value()).toBe("soon");
  expect(texts(find(copy.render(), "inline-error-time_estimate"))).toEqual([
    "Write the estimate like 4, 4:30 or 8h 30m.",
  ]);
});

test("a save's note shows for 10 seconds, then goes away", async () => {
  const copy = await panel();
  publishNote("SHOP-41", "priority", "Saved", false);
  await flush();
  expect(texts(find(copy.render(), "note-priority"))).toEqual(["Saved"]);
  fireTimers(9_000);
  await flush();
  expect(find(copy.render(), "note-priority")).toBeDefined();
  const seen = version();
  fireTimers(10_000);
  await flush();
  expect(version()).toBeGreaterThan(seen); // it redraws
  expect(find(copy.render(), "note-priority")).toBeUndefined();
  // an old note left in shared state is never drawn
  share("bakers.fieldNote", { ...noteNow("ticket_type"), at: Date.now() - 10_000 });
  await flush();
  expect(find(copy.render(), "note-ticket_type")).toBeUndefined();
});

test("the end of a note's time leaves a newer note alone", async () => {
  const copy = await panel();
  share("bakers.fieldNote", { ...noteNow("priority"), at: Date.now() - 1 });
  await flush();
  const [first] = env.timers.filter((t) => !t.every && t.ms <= 10_000);
  publishNote("SHOP-41", "ticket_type", "Saved", false);
  await flush();
  first.fn(cx());
  await flush();
  expect(texts(find(copy.render(), "note-ticket_type"))).toEqual(["Saved"]);
});

test("opening a field's picker takes that field's note away; another field's note stays", async () => {
  const copy = await panel();
  share("bakers.fieldNote", noteNow("priority", "No.", true));
  await flush();
  click(find(copy.render(), "value-ticket_type"));
  expect(texts(find(copy.render(), "note-priority"))).toEqual(["No."]);
  click(find(copy.render(), "value-priority"));
  expect(env.shared["bakers.fieldNote"] ?? null).toBe(null);
  expect(find(copy.render(), "note-priority")).toBeUndefined();
});

test("a second pick while the first is saved is ignored: one write, no conflict", async () => {
  const copy = await picker({ field: "priority", base: 2 });
  const high = copy.inner.items().find((i: any) => i.label === "High");
  const low = copy.inner.items().find((i: any) => i.label === "Low");
  high.choose(cx());
  low.choose(cx());
  await flush();
  expect(sent()).toEqual([["bakers_ticket_update", { ticket: "SHOP-41", priority: 1 }]]);
  expect(env.shared["bakers.fieldNote"]).toMatchObject({ field: "priority", text: "Saved" });
});

test("a label's × clicked again while its removal is saved writes once", async () => {
  const copy = await panel();
  env.calls.length = 0;
  click(find(copy.render(), "label-x-checkout"));
  click(find(copy.render(), "label-x-Question"));
  click(find(copy.render(), "label-x-checkout"));
  await flush();
  expect(sent()).toEqual([
    ["bakers_ticket_update", { ticket: "SHOP-41", labels_remove: ["checkout"] }],
  ]);
  expect(env.shared["bakers.fieldNote"]).toMatchObject({ field: "labels", text: "Saved" });
});

test("after a failed toggle the queued toggles are dropped; the field keeps the real error", async () => {
  const copy = await picker(
    { field: "reviewers", base: [] },
    { jsonapi: { users: USERS }, bakers_ticket_update: new Error("Reviewers are locked.") },
  );
  const pat = copy.inner.items().find((i: any) => i.label === "Pat Ray");
  const kim = copy.inner.items().find((i: any) => i.label === "Kim Lee");
  pat.choose(cx());
  kim.choose(cx());
  await flush();
  expect(sent()).toEqual([
    ["bakers_ticket_update", { ticket: "SHOP-41", reviewers_add: ["usr-pat"] }],
  ]);
  expect(env.shared["bakers.fieldNote"]).toMatchObject({
    field: "reviewers",
    text: "Reviewers are locked.",
    error: true,
  });
  expect(closed()).toBe(true);
});

const storeModule: any = await import("../../../mods/bakers/ticket/store.js");

/** The tickets' read again after a save fails for the length of fn. */
async function failingRefresh<T>(fn: () => Promise<T>) {
  const s = storeModule.getStore();
  const original = s.refresh;
  s.refresh = async () => {
    throw new Error("The tickets could not be read.");
  };
  try {
    return await fn();
  } finally {
    s.refresh = original;
  }
}

test("a failed read after a save still closes a single picker and keeps a list picker's queue going", async () => {
  const single = await picker({ field: "priority", base: 2 });
  await failingRefresh(async () => {
    await choose(single, "High");
    expect(sent()).toEqual([["bakers_ticket_update", { ticket: "SHOP-41", priority: 1 }]]);
    expect(closed()).toBe(true);
  });
  const multi = await picker({ field: "reviewers", base: [] }, { jsonapi: { users: USERS } });
  await withRead({ reviewers: [] }, () =>
    failingRefresh(async () => {
      const pat = multi.inner.items().find((i: any) => i.label === "Pat Ray");
      pat.choose(cx());
      await flush();
      // the server has Pat now; the queue goes on with the next toggle
      read.u41.reviewers = ["usr-pat"];
      const kim = multi.inner.items().find((i: any) => i.label === "Kim Lee");
      kim.choose(cx());
      await flush();
      expect(sent()).toEqual([
        ["bakers_ticket_update", { ticket: "SHOP-41", reviewers_add: ["usr-pat"] }],
        ["bakers_ticket_update", { ticket: "SHOP-41", reviewers_add: ["usr-kim"] }],
      ]);
    }),
  );
});

test("while the panel draws from the list's row, no property can be picked or edited in place", async () => {
  const copy = await panel();
  const serve = env.fetch;
  let release = () => {};
  const gate = new Promise<void>((r) => (release = r));
  env.fetch = async (url: string, opts?: any) => {
    if (/\/bb_ticket\/bb_ticket\/[^/?]+(\?|$)/.test(String(url))) await gate;
    return serve(url, opts);
  };
  share("bakers.selected", "SHOP-56");
  await flush();
  const root = copy.render();
  expect(copy.inner.doc.partial).toBe(true);
  const clickable: string[] = [];
  walk(root, (n: any) => {
    const id = n.calls?.id?.[0];
    if (typeof id === "string" && /^(value|label|prop|inline)-/.test(id) && n.calls.on_click)
      clickable.push(id);
  });
  expect(clickable).toEqual([]);
  expect(find(root, "properties")).toBeUndefined();
  release();
  await flush();
  expect(find(copy.render(), "value-priority").calls.on_click).toBeDefined();
});
