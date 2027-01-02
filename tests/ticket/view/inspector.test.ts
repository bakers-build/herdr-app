// The pickers of a ticket's fields, what a save says at its field, and what a closed ticket still takes.
import { beforeEach, expect, test } from "bun:test";
import { activeSpace, backend, list, read, resetMod, mountTicket } from "../../fixtures/shop";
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

const { publishNote, saveField }: any = await import("../../../mods/bakers/ticket/fields.js");
const { serveRequested }: any = await import("../../../mods/bakers/ticket/store.js");
const { findNode }: any = await import("../../../mods/bakers/core/herdr.js");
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
  const w = await mountTicket();
  // its keys go to the tab, not to the middle
  return Object.assign(w.properties, { middle: w.middle });
}

const USERS = [
  { id: "u-me", display_name: "Pascal Glass" },
  { id: "usr-kim", display_name: "Kim Lee" },
  { id: "usr-pat", display_name: "Pat Ray" },
];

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

test("Type: its names, no clear row (the tool cannot clear it)", async () => {
  const type = await picker({ field: "ticket_type", base: "bug" });
  expect(rows(type)).toEqual(["feature", "bug", "chore", "deployment", "verification"]);
  expect(current(type)).toEqual(["bug"]);
  await choose(type, "feature");
  expect(sent()).toEqual([["bakers_ticket_classify", { ticket: "SHOP-41", type: "feature" }]]);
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

test("a label chosen stands in the ticket's header at once", async () => {
  const before = list[0].labels;
  try {
    await panel({
      bakers_ticket_update: () => {
        list[0].labels = ["Question", "checkout", "idea"];
        return {};
      },
    });
    findNode(env.layout, "center").active = "detail-ticket";
    const head = mount(await load("bakers/main.js"), { view: "shell.head" });
    const labels = () => texts(find(head.render(), "head-fact-labels"));
    expect(labels()).toEqual(["Question, checkout"]);
    await saveField("SHOP-41", "labels", ["Question", "checkout"], { add: ["idea"], remove: [] });
    await serveRequested(); // the window task's next turn, within 250 ms
    await flush();
    expect(labels()).toEqual(["Question, checkout, idea"]);
  } finally {
    list[0].labels = before;
  }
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

/** The list with epics: two open ones of the project, one closed, one of another project. */
const EPICS = {
  jsonapi: {
    tickets: [
      ...list,
      { id: "u40", identifier: "SHOP-40", title: "Checkout", state: "plan", type: "epic" },
      { id: "u30", identifier: "SHOP-30", title: "Search", state: "working", type: "epic" },
      { id: "u20", identifier: "SHOP-20", title: "Old", state: "done", type: "epic", closed: true },
      { id: "a9", identifier: "API-9", title: "Api", state: "plan", type: "epic", project: "p2" },
    ],
  },
};

test("Parent: the project's open epics, which are known without a request; No parent clears", async () => {
  const copy = await picker({ field: "parent_id", base: null }, EPICS);
  const offered = ["No parent", "SHOP-40 · Checkout", "SHOP-30 · Search"];
  expect(rows(copy).sort()).toEqual([...offered].sort());
  copy.inner.load(cx());
  await flush();
  expect(fetched()).toEqual([]);
  expect(tools()).toEqual([]);
  await choose(copy, "SHOP-40 · Checkout");
  expect(sent()).toEqual([["bakers_ticket_update", { ticket: "SHOP-41", parent: "SHOP-40" }]]);
  expect(closed()).toBe(true);
  await withRead({ parent: { identifier: "SHOP-56" } }, async () => {
    const again = await picker({ field: "parent_id", base: "SHOP-56" }, EPICS);
    expect(current(again)).toEqual(["SHOP-56"]); // not an epic, still the one that is set
    await choose(again, "No parent");
    expect(sent()).toEqual([["bakers_ticket_update", { ticket: "SHOP-41", parent: "" }]]);
  });
});

test("Parent: a typed text finds any open ticket of the project, not closed and not itself", async () => {
  const copy = await picker({ field: "parent_id", base: null }, EPICS);
  copy.inner.input.type("delivery");
  await flush();
  expect(rows(copy)).toEqual(["SHOP-56 · Show delivery date on the product page"]);
  copy.inner.input.type("SHOP-4");
  await flush();
  for (const id of ["SHOP-41 ", "SHOP-49 "])
    expect(rows(copy).some((r: string) => r.startsWith(id))).toBe(false);
});

test("Parent: a project without an open epic says so", async () => {
  const copy = await picker({ field: "parent_id", base: null });
  expect(rows(copy)).toEqual(["No parent", "No open epics"]);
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

test("Blocked by: a refused save says why in a message where its row is not on screen, a good one nothing", async () => {
  const notes = () => env.calls.filter((c) => c.fn === "notify").map((c: any) => c.args[0]);
  const bad = await picker(
    { field: "blocked_by", base: [] },
    { bakers_ticket_update: new Error("No such ticket.") },
  );
  await choose(bad, bad.inner.items()[1].label);
  expect(notes()).toMatchObject([
    { title: "SHOP-41: Blocked by was not saved", body: "No such ticket.", level: "error" },
  ]);
  const good = await picker({ field: "blocked_by", base: [] });
  await choose(good, good.inner.items()[1].label);
  expect(notes()).toEqual([]);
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

const { estimateText, parseEstimate }: any = await import(
  "../../../mods/bakers/ticket/estimate.js"
);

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

test("estimateText writes what parseEstimate reads; nothing for less than half a minute", () => {
  expect([28800, 1800, 5400].map(estimateText)).toEqual(["8h", "30m", "1h 30m"]);
  for (const none of [null, undefined, 0, 20]) expect(estimateText(none)).toBe("");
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

const rules: any = await import("../../../mods/bakers/ticket/rules.js");

test("fieldEditable: open, all; done or cancelled, only Estimate and Origin; closed otherwise, none", () => {
  const fields = [
    "assignee_user_id",
    "priority",
    "labels",
    "time_estimate",
    "blocked_by",
    "origin",
  ];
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

// --- Review findings -----------------------------------------------------------------------

/** A note of a save as ticket/fields.js publishes it, made now. */
const noteNow = (field: string, text = "Saved", error = false, ticket = "SHOP-41") => ({
  ticket,
  field,
  text,
  error,
  at: Date.now(),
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
  expect(copy.inner.doc.detail.partial).toBe(true);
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

test("Blocked by: on screen its row says why a save was refused, and no message does", async () => {
  const copy = await panel({ bakers_ticket_update: new Error("No such ticket.") });
  findNode(env.layout, "center").active = "detail-ticket";
  env.shared["bakers.sideTab"] = { ticket: "properties" };
  await saveField("SHOP-41", "blocked_by", [], { add: ["SHOP-56"] });
  await flush();
  expect(texts(find(copy.render(), "note-blocked_by"))).toEqual(["No such ticket."]);
  expect(env.calls.filter((c) => c.fn === "notify")).toEqual([]);
});

test("a save refused for another ticket than the one shown is a message, whatever the field", async () => {
  await panel({
    bakers_ticket_update: new Error("It is locked."),
    bakers_ticket_classify: new Error("It is locked."),
  });
  findNode(env.layout, "center").active = "detail-ticket";
  env.shared["bakers.sideTab"] = { ticket: "properties" };
  env.shared["bakers.selected"] = "SHOP-59";
  await saveField("SHOP-41", "blocked_by", [], { add: ["SHOP-56"] });
  await saveField("SHOP-41", "priority", read.u41.priority, { value: 1 });
  expect(env.calls.filter((c) => c.fn === "notify").map((c) => c.args[0])).toEqual([
    { title: "SHOP-41: Blocked by was not saved", body: "It is locked.", level: "error" },
    { title: "SHOP-41: Priority was not saved", body: "It is locked.", level: "error" },
  ]);
});
