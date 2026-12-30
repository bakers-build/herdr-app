import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { bakersLayout } from "../../../scripts/layout.js";
import {
  activeSpace,
  applies,
  backend,
  list,
  live,
  read,
  NOW,
  resetMod,
} from "../../fixtures/shop";
import {
  asCopy,
  click,
  env,
  fetched,
  find,
  findText,
  fireTimers,
  flush,
  hostCall,
  load,
  mount,
  reset,
  retire,
  runs,
  sent,
  texts,
  tools,
  walk,
} from "../../harness";

const { share }: any = await import("../../../mods/bakers/core/signal.js");

const actions: any = await import("../../../mods/bakers/core/actions.js");
const store: any = await import("../../../mods/bakers/ticket/store.js");
const terminal: any = await import("../../../mods/bakers/ticket/terminal.js");
const { findNode }: any = await import("../../../mods/bakers/core/herdr.js");
const main = await Bun.file(new URL("../../fixtures/herdr-main.json", import.meta.url)).json();

const writes = () => tools().filter(([t]) => !/_(read|list|search)$/.test(t));

beforeEach(() => {
  reset();
  resetMod();
  setSystemTime(new Date(NOW)); // ages do not depend on how long the suite has run
});

afterEach(() => setSystemTime());

/** A full refresh, taken up by the panel. */
async function refreshed() {
  await store.refresh();
  await flush();
}

/** The panel on the selected ticket, SHOP-41 unless a test selected another; none when select is false. */
async function panel(select = true, extra: Record<string, unknown> = {}) {
  activeSpace();
  backend({ bakers_ticket_update: {}, bakers_ticket_classify: {}, ...extra });
  if (select) env.shared["bakers.selected"] ??= "SHOP-41";
  env.focused = { space: "s1", tab: "t0", pane: "p1" };
  const Bakers = await load("bakers/main.js");
  const copy = mount(Bakers, { view: "ticket.context" });
  await flush();
  copy.render();
  await flush();
  return copy;
}

test("it follows the selected ticket", async () => {
  const root = (await panel()).render();
  expect(texts(find(root, "doc-header")).slice(0, 3)).toEqual(["SHOP-41", "working", "Frozen"]);
});

test("a leftover ticket tab in front does not move the panel off the selection", async () => {
  env.shared["bakers.selected"] = "SHOP-56";
  const copy = await panel();
  env.spaces[0].tabs.push({ id: "t5", name: "SHOP-41 working", index: 2, active: true });
  env.focused = { space: "s1", tab: "t5", pane: "p1" };
  expect(texts(find(copy.render(), "doc-header")).slice(0, 2)).toEqual(["SHOP-56", "plan"]);
});

test("nothing selected says so", async () => {
  const copy = await panel(false);
  expect(texts(copy.render())).toEqual(["No ticket selected"]);
});

/** Herdr's layout with the panel shown on its ticket child. */
function onTicket() {
  env.layout = bakersLayout(main);
  findNode(env.layout, "panel").hidden = false;
  findNode(env.layout, "panel-body").active = "ticket";
}

test("Agent and runner: the line, three actions and the key hint", async () => {
  env.terminals = [live("t7", "SHOP-41", { status: "blocked" })];
  env.agents = [{ address: "t7", since: NOW - 35 * 60000 }];
  const root = (await panel()).render();
  const s = find(root, "agent-section");
  expect(texts(s)).toEqual([
    "AGENT AND RUNNER",
    "Claude Code needs you",
    "on this computer, 35m",
    "studio-mac runner",
    "online",
    "Show agent",
    "Move to...",
    "Cancel run...",
    "R moves, G shows the agent.",
  ]);
  for (const id of ["show-agent", "move-to", "cancel-run"]) {
    expect(find(s, id).calls.h).toEqual([24]);
    expect(find(s, id).calls.text_size).toEqual([11]);
  }
  onTicket();
  env.calls.length = 0;
  click(find(s, "show-agent"));
  expect(sent().map(([c]) => c)).toEqual(["layout.select", "layout.show", "layout.set"]);
  await applies();
  expect(sent()).toEqual([["pane.focus", { terminal: "t7" }]]);
});

test("Show agent never opens a tab; it shows the panel with the run and focuses it", async () => {
  env.shared["bakers.selected"] = "SHOP-56";
  env.terminals = [live("t9", "SHOP-56")];
  const copy = await panel();
  env.layout = bakersLayout(main);
  env.calls.length = 0;
  click(find(copy.render(), "show-agent"));
  expect(runs().some(([c]) => c === "tab.new")).toBe(false);
  const set: any = sent().find(([c]) => c === "layout.set")?.[1];
  expect(findNode(set.layout, "panel").hidden).toBe(false);
  expect(findNode(set.layout, "panel-body").active).toBe("ticket");
  await applies();
  expect(runs().filter(([c]) => c === "pane.focus")).toEqual([["pane.focus", { terminal: "t9" }]]);
  expect(env.shared["bakers.runFocus"]).toBe(null);
});

test("Show agent after Hide shows the run again", async () => {
  env.terminals = [live("t7")];
  const copy = await panel();
  onTicket();
  terminal.syncRun();
  await applies();
  findNode(env.layout, "run").hidden = true;
  env.shared["bakers.runHidden"] = true;
  env.calls.length = 0;
  click(find(copy.render(), "show-agent"));
  expect(runs().slice(2)).toEqual([
    ["layout.show", { id: "run" }],
    ["pane.focus", { terminal: "t7" }],
  ]);
});

test("without a live run Show agent is disabled and says where the run is", async () => {
  const tickets = list.map((t) => (t.id === "u41" ? { ...t, claim_machine: "studio-mac" } : t));
  const away = find((await panel(true, { jsonapi: { tickets } })).render(), "show-agent");
  expect(away.calls.disabled).toEqual([true]);
  expect(away.calls.tooltip).toEqual(["The run is on studio-mac, which Herdr is not connected to"]);
  reset();
  resetMod();
  env.terminals = [live("t7", "SHOP-41", { state: "exited" })];
  const ended = find((await panel()).render(), "show-agent");
  expect(ended.calls.disabled).toEqual([true]);
  expect(ended.calls.tooltip).toEqual(["No live run terminal"]);
});

test("Properties as drawn, one per line; assignee and reviewers come from JSON:API", async () => {
  const copy = await panel();
  expect(texts(find(copy.render(), "properties"))).toEqual([
    "PROPERTIES",
    "Assignee",
    "None",
    "Reviewers",
    "None",
    "Type",
    "bug",
    "Priority",
    "Medium",
    "Labels",
    "Question",
    "×",
    "checkout",
    "×",
    "+",
    "Runner",
    "studio-mac runner",
    "Open",
    "Recipe",
    "matt",
    "Estimate",
    "8h",
    "Spent",
    "None",
  ]);
  click(find(copy.render(), "code-toggle"));
  expect(findText(copy.render(), "shop-41-checkout-empty-cart").calls.font_family).toEqual([
    "JetBrains Mono",
  ]);
});

test("an origin with a web address opens with the system's opener", async () => {
  const copy = await panel();
  click(find(copy.render(), "relations-toggle"));
  env.calls.length = 0;
  click(find(copy.render(), "origin-open"));
  expect(env.calls.find((c) => c.fn === "exec")?.args).toEqual([
    "open",
    ["https://support.example/cases/812"],
  ]);
});

test("Type and Recipe open their picker on the value shown", async () => {
  const copy = await panel();
  env.calls.length = 0;
  click(find(copy.render(), "value-ticket_type"));
  click(find(copy.render(), "value-recipe"));
  const opened = env.calls.filter((c) => c.fn === "openOverlay").map((c: any) => c.args[0].props);
  expect(opened).toEqual([
    { view: "ticket.field-picker", ticket: "SHOP-41", field: "ticket_type", base: "bug" },
    { view: "ticket.field-picker", ticket: "SHOP-41", field: "recipe", base: "matt" },
  ]);
  expect(writes()).toEqual([]);
});

// Developer live check: the server refuses label changes on a closed ticket, so its panel offers none.
test("a closed ticket's labels have no × and no +", async () => {
  const tickets = list.map((t) =>
    t.identifier === "SHOP-41" ? { ...t, state: "done", closed: true } : t,
  );
  const copy = await panel(true, { jsonapi: { tickets } });
  const root = copy.render();
  expect(findText(root, "Question")).toBeDefined();
  expect(find(root, "label-add")).toBeUndefined();
  expect(find(root, "label-x-Question")).toBeUndefined();
});

test("a label's × removes it at once; + opens the Labels picker", async () => {
  const copy = await panel();
  env.calls.length = 0;
  click(find(copy.render(), "label-x-checkout"));
  await flush();
  expect(writes()).toEqual([
    ["bakers_ticket_update", { ticket: "SHOP-41", labels_remove: ["checkout"] }],
  ]);
  env.calls.length = 0;
  click(find(copy.render(), "label-add"));
  expect(env.calls.find((c) => c.fn === "openOverlay")?.args[0]).toEqual({
    mod: "bakers",
    props: {
      view: "ticket.field-picker",
      ticket: "SHOP-41",
      field: "labels",
      base: ["Question", "checkout"],
    },
    kind: "popup",
    width: 280,
  });
  env.calls.length = 0;
  await actions.perform(["ticket.labels", "SHOP-41", { labels_add: ["ui"] }]);
  expect(writes()).toEqual([["bakers_ticket_update", { ticket: "SHOP-41", labels_add: ["ui"] }]]);
});

test("Unfreeze..., Move to... and Cancel run... ask first and send nothing", async () => {
  const copy = await panel();
  env.calls.length = 0;
  click(find(copy.render(), "unfreeze"));
  click(find(copy.render(), "cancel-run"));
  click(find(copy.render(), "move-to"));
  const opened = env.calls.filter((c) => c.fn === "openOverlay").map((c: any) => c.args[0].props);
  expect(opened[0]).toMatchObject({ view: "dialog", form: "unfreeze", ticket: "SHOP-41" });
  expect(opened[1]).toMatchObject({ view: "dialog", form: "cancel", ticket: "SHOP-41" });
  expect(opened[2]).toMatchObject({ view: "ticket.actions", ticket: "SHOP-41", page: "move" });
  expect(env.calls.filter((c) => c.fn === "openOverlay")[2].args[0]).toEqual({
    mod: "bakers",
    props: { view: "ticket.actions", ticket: "SHOP-41", page: "move" },
    kind: "window",
    key: "bakers.actions",
    width: 480,
    height: 490,
  });
  expect(writes()).toEqual([]);
});

test("a ticket without activity shows only the heading", async () => {
  const root = (await panel()).render();
  expect(texts(find(root, "activity"))).toEqual(["ACTIVITY"]);
});

test("Activity lists bb_activity entries, newest first, with their ages", async () => {
  const now = Date.now();
  const root = (
    await panel(true, {
      jsonapi: {
        activity: [
          { id: "a1", kind: "created", created: new Date(now - 180 * 60000).toISOString() },
          {
            id: "a2",
            kind: "status_changed",
            previous_state: "qualification",
            new_state: "working",
            created: new Date(now - 60 * 60000).toISOString(),
          },
        ],
      },
    })
  ).render();
  expect(texts(find(root, "activity"))).toEqual([
    "ACTIVITY",
    "qualification to working",
    "1h",
    "Created",
    "3h",
  ]);
});

test("Runs tab: every run, state, agent and age; the Overview has no Runs zone", async () => {
  const at = (min: number) => new Date(Date.now() - min * 60000).toISOString();
  const runs = [
    { id: "r7", state: "done", agent: "claude", started_at: at(300), closed: true },
    { id: "r8", state: "failed", agent: "codex", started_at: at(120), closed: true },
    { id: "r9", state: "done", agent: "claude", started_at: at(30), closed: true },
  ];
  env.shared["bakers.selected"] = "SHOP-56";
  const tickets = list.map((t) => (t.id === "u56" ? { ...t, runs } : t));
  const copy = await panel(true, { jsonapi: { tickets } });
  expect(find(copy.render(), "zone-runs")).toBeUndefined();
  expect(find(copy.render(), "runs")).toBeUndefined();
  click(find(copy.render(), "tab-runs"));
  const root = copy.render();
  expect(find(root, "zone-description")).toBeUndefined();
  expect(texts(find(root, "runs"))).toEqual([
    "done",
    "Claude Code",
    "5h",
    "failed",
    "Codex",
    "2h",
    "done",
    "Claude Code",
    "30m",
  ]);
});

test("the panel holds the document: title, description and comments", async () => {
  const t = texts((await panel()).render());
  expect(t).toContain("Checkout fails with an empty cart");
  expect(t).toContain("DESCRIPTION");
  expect(t.some((x) => x.startsWith("COMMENTS"))).toBe(true);
});

const markdownOf = (node: any) => {
  let text: string | undefined;
  walk(node, (n: any) => {
    if (text === undefined && n.kind === "markdown") text = n.arg?.text;
  });
  return text;
};

test("Description, Acceptance criteria and Summary are canvas zones; only the description has Edit...", async () => {
  const root = (await panel()).render();
  const body = find(root, "panel-content");
  const ids = body.nodes.map((n: any) => n.calls.id?.[0]);
  const at = ids.indexOf("zone-description");
  expect(ids.slice(at, at + 2)).toEqual(["zone-description", "zone-acceptance-criteria"]);
  expect(ids.slice(0, at)).toEqual(["ticket-project", "doc-header", "title", "ticket-tabs"]);
  expect(find(find(root, "zone-description"), "section-description")).toBeDefined();
  expect(find(find(root, "zone-acceptance-criteria"), "section-acceptance")).toBeDefined();
  expect(find(find(root, "zone-summary"), "section-summary")).toBeDefined();
  expect(texts(find(root, "section-acceptance"))).toEqual(["ACCEPTANCE CRITERIA", "None yet."]);
  expect(texts(find(root, "section-summary"))).toEqual(["SUMMARY", "None yet."]);
  expect(texts(find(root, "section-description")).slice(0, 2)).toEqual(["DESCRIPTION", "Edit..."]);
  expect(markdownOf(find(root, "section-description"))).toBe(read.u41.description);
  const edit = find(root, "edit-description");
  expect(edit.calls.h).toEqual([20]);
  expect(edit.calls.text_size).toEqual([11]);
});

test("AC9: no comment is editable in the panel: no Edit... on acceptance or summary", async () => {
  const root = (await panel()).render();
  const ids: string[] = [];
  const walk = (n: any) => {
    const id = n?.calls?.id?.[0];
    if (typeof id === "string") ids.push(id);
    for (const c of n?.nodes ?? []) walk(c);
  };
  walk(root);
  expect(ids.filter((id) => id.startsWith("edit-"))).toEqual(["edit-description"]);
});

test("Edit... opens the description popup 640 wide and writes nothing", async () => {
  const copy = await panel();
  env.calls.length = 0;
  click(find(copy.render(), "edit-description"));
  const spec: any = env.calls.find((c) => c.fn === "openOverlay")?.args[0];
  expect(spec).toMatchObject({
    props: { view: "dialog", form: "section", ticket: "SHOP-41", section: "description" },
    kind: "dialog",
    width: 640,
  });
  expect(writes()).toEqual([]);
});

test("AC4: after a refresh, the panel shows the newest acceptance", async () => {
  const copy = await panel();
  expect(texts(find(copy.render(), "section-acceptance"))).toContain("None yet.");
  const before = read.u41.comments;
  read.u41.comments = [
    ...before,
    {
      id: "a9",
      type: "acceptance",
      author: "pg",
      created: new Date().toISOString(),
      body: "Saved.",
    },
  ];
  try {
    await refreshed();
    expect(markdownOf(find(copy.render(), "section-acceptance"))).toBe("Saved.");
  } finally {
    read.u41.comments = before;
  }
});

test("a click on a link opens it with the system's opener", async () => {
  const copy = await panel();
  env.calls.length = 0;
  click(find(copy.render(), "link-0"));
  expect(env.calls.find((c) => c.fn === "exec")?.args).toEqual([
    "open",
    ["https://git.example/acme/shop/merge_requests/91"],
  ]);
});

/** Holds the answers to reads of one ticket (by UUID) until `release` runs; the rest is served as before. */
function holdDetail() {
  const serve = env.fetch;
  let release = () => {};
  const gate = new Promise<void>((r) => (release = r));
  env.fetch = async (url: string, opts?: any) => {
    if (/\/bb_ticket\/bb_ticket\/[^/?]+(\?|$)/.test(String(url))) await gate;
    return serve(url, opts);
  };
  return () => release();
}

test("a selected ticket shows its header and title from the list row while the detail loads", async () => {
  const copy = await panel();
  const release = holdDetail();
  share("bakers.selected", "SHOP-56");
  await flush();
  const root = copy.render();
  expect(texts(find(root, "doc-header")).slice(0, 2)).toEqual(["SHOP-56", "plan"]);
  expect(find(root, "title")).toBeDefined();
  expect(texts(root)).not.toContain("Loading SHOP-56...");
  expect(texts(root)).toContain("Loading...");
  // Nothing edits or moves a ticket that is not read yet.
  expect(find(root, "edit").calls.disabled).toEqual([true]);
  release();
  await flush();
  expect(texts(copy.render())).not.toContain("Loading...");
  expect(find(copy.render(), "edit").calls.disabled).toBeUndefined();
});

test("a ticket read before a refresh shows at once and is read once in the background", async () => {
  const copy = await panel();
  share("bakers.selected", "SHOP-56");
  await flush();
  share("bakers.selected", "SHOP-41");
  await flush();
  await refreshed();
  const release = holdDetail();
  share("bakers.selected", "SHOP-56");
  env.calls.length = 0;
  await flush(1);
  const root = copy.render();
  expect(find(root, "section-description")).toBeDefined();
  expect(texts(root)).not.toContain("Loading...");
  const reads = () => fetched().filter((u) => /bb_ticket\/bb_ticket\/[^/?]+(\?|$)/.test(u)).length;
  await flush(5);
  expect(reads()).toBe(1);
  release();
  await flush();
  expect(find(copy.render(), "section-description")).toBeDefined();
  share("bakers.selected", "SHOP-41");
  await flush();
  share("bakers.selected", "SHOP-56");
  await flush();
  expect(reads()).toBe(1);
});

test("the activity is requested by identifier before the detail is answered", async () => {
  const copy = await panel();
  const release = holdDetail();
  share("bakers.selected", "SHOP-56");
  env.calls.length = 0;
  await flush();
  expect(fetched().some((u) => u.includes("bb_activity") && u.includes("SHOP-56"))).toBe(true);
  release();
  await flush();
  copy.render();
});

test("late results of the ticket left are not drawn into the new one", async () => {
  const copy = await panel();
  const release = holdDetail();
  share("bakers.selected", "SHOP-56");
  await flush();
  share("bakers.selected", "SHOP-41");
  release();
  await flush();
  expect(texts(find(copy.render(), "doc-header")).slice(0, 1)).toEqual(["SHOP-41"]);
});

test("a ticket outside the list opened before shows its cached detail at once", async () => {
  const copy = await panel();
  share("bakers.selected", "SHOP-49");
  await flush();
  expect(texts(find(copy.render(), "doc-header")).slice(0, 1)).toEqual(["SHOP-49"]);
  share("bakers.selected", "SHOP-41");
  await flush();
  const release = holdDetail();
  share("bakers.selected", "SHOP-49");
  await flush(1);
  const root = copy.render();
  expect(texts(root)).not.toContain("Loading SHOP-49...");
  expect(texts(find(root, "doc-header")).slice(0, 1)).toEqual(["SHOP-49"]);
  expect(find(root, "section-description")).toBeDefined();
  release();
  await flush();
});

// open:<id> (a toast, Go to ticket) on a ticket outside the list that was read before selects it
// without waiting for the network; the panel then shows the cached detail.
test("opening a ticket outside the list read before selects it at once", async () => {
  const { open }: any = await import("../../../mods/bakers/ticket/view/commands.js");
  const copy = await panel();
  share("bakers.selected", "SHOP-49");
  await flush();
  share("bakers.selected", "SHOP-41");
  await flush();
  // Hold every ticket read, by uuid or by identifier (a search), until released.
  const serve = env.fetch;
  let release = () => {};
  const gate = new Promise<void>((r) => (release = r));
  env.fetch = async (url: string, opts?: any) => {
    if (/\/bb_ticket\/bb_ticket(\/|\?|$)/.test(String(url))) await gate;
    return serve(url, opts);
  };
  void open.run("SHOP-49");
  await flush();
  expect(env.shared["bakers.selected"]).toBe("SHOP-49");
  expect(texts(find(copy.render(), "doc-header")).slice(0, 1)).toEqual(["SHOP-49"]);
  release();
  await flush();
});

// HERDRAPP-50: the panel places the ticket like the web ticket page (ticket/placement.js).
const { PANEL_PLACEMENT, slug }: any = await import("../../../mods/bakers/ticket/placement.js");
const { key, cx }: any = await import("../../harness");
const { INSPECTOR_BESIDE_MIN }: any = await import("../../../mods/bakers/ticket/view/context.js");

/** SHOP-41 with document comments: two plans (the newer wins), a spec, a review. */
async function withDocuments<T>(fn: () => Promise<T>) {
  const before = read.u41.comments;
  const at = (min: number) => new Date(Date.now() - min * 60000).toISOString();
  read.u41.comments = [
    ...before,
    { id: "d1", type: "plan", author: "Claude Code", created: at(50), body: "Old plan." },
    { id: "d2", type: "spec", author: "Claude Code", created: at(40), body: "The spec." },
    { id: "d3", type: "plan", author: "Claude Code", created: at(30), body: "New plan." },
    { id: "d4", type: "review", author: "pg", created: at(20), body: "OK.\n\nDetails." },
  ];
  try {
    return await fn();
  } finally {
    read.u41.comments = before;
  }
}

const activeTab = (root: any) =>
  ["spec", "plan", "test", "review"].find((k) => find(root, `doc-tab-${k}`)?.calls.border_b_2);

test("the panel draws the canvas zones, then the inspector groups, in the placement's order", async () => {
  await withDocuments(async () => {
    const root = (await panel()).render();
    const drawn: string[] = [];
    walk(root, (n: any) => {
      const id = n?.calls?.id?.[0];
      if (/^(zone|group)-/.test(id ?? "")) drawn.push(id);
    });
    expect(drawn).toEqual([
      ...PANEL_PLACEMENT.canvas.map((i: string) => `zone-${slug(i)}`),
      ...PANEL_PLACEMENT.inspector.map((i: string) => `group-${slug(i)}`),
    ]);
  });
});

/** The panel laid out at a width: what on_size_change reports after layout. */
function sized(copy: any, width: number) {
  find(copy.render(), "ticket-panel").calls.on_size_change[0]({ width, height: 800 }, cx());
  return copy.render();
}

const columnOf = (column: any) => {
  const ids: string[] = [];
  walk(column, (n: any) => {
    const id = n?.calls?.id?.[0];
    if (/^(zone|group)-/.test(id ?? "")) ids.push(id);
  });
  return ids;
};

test("a wide panel draws the inspector as a column beside the canvas, each scrolling on its own", async () => {
  await withDocuments(async () => {
    const root = sized(await panel(), INSPECTOR_BESIDE_MIN);
    const columns = find(root, "panel-columns");
    expect(columns).toBeTruthy();
    const canvas = find(columns, "canvas-scroll");
    const inspector = find(columns, "inspector-scroll");
    expect(columns.nodes).toEqual([canvas, inspector]);
    // A row centres its children: only stretched do the columns take its height and scroll.
    expect(columns.calls.items_stretch).toBeTruthy();
    // Header, title and tabs scroll with the canvas, so a short panel still reaches them.
    expect(find(canvas, "doc-header")).toBeTruthy();
    expect(find(canvas, "ticket-tabs")).toBeTruthy();
    expect(canvas.calls.overflow_y_scrollbar).toBeTruthy();
    expect(inspector.calls.overflow_y_scrollbar).toBeTruthy();
    expect(columnOf(canvas)).toEqual(PANEL_PLACEMENT.canvas.map((i: string) => `zone-${slug(i)}`));
    expect(columnOf(inspector)).toEqual(
      PANEL_PLACEMENT.inspector.map((i: string) => `group-${slug(i)}`),
    );
  });
});

test("a panel narrower than the threshold stacks the inspector below the canvas", async () => {
  await withDocuments(async () => {
    const root = sized(await panel(), INSPECTOR_BESIDE_MIN - 1);
    expect(find(root, "panel-columns")).toBeUndefined();
    expect(columnOf(find(root, "panel-content"))).toEqual([
      ...PANEL_PLACEMENT.canvas.map((i: string) => `zone-${slug(i)}`),
      ...PANEL_PLACEMENT.inspector.map((i: string) => `group-${slug(i)}`),
    ]);
  });
});

test("the threshold is in the script's pixels: sizes are window pixels, divided by the zoom", async () => {
  await withDocuments(async () => {
    env.zoom = 2;
    const copy = await panel();
    expect(find(sized(copy, 2 * INSPECTOR_BESIDE_MIN - 2), "panel-columns")).toBeUndefined();
    expect(find(sized(copy, 2 * INSPECTOR_BESIDE_MIN), "panel-columns")).toBeTruthy();
  });
});

test("Documents: one tab per present kind in web order, showing the newest of that kind only", async () => {
  await withDocuments(async () => {
    const root = (await panel()).render();
    const zone = find(root, "zone-documents");
    expect(
      ["spec", "plan", "test", "review"].map((k) => Boolean(find(zone, `doc-tab-${k}`))),
    ).toEqual([true, true, false, true]);
    expect(texts(find(zone, "doc-tabs"))).toEqual(["Spec", "Plan", "Review"]);
    expect(activeTab(root)).toBe("spec");
    expect(markdownOf(find(zone, "doc-body"))).toBe("The spec.");
  });
});

test("Documents: a click or D switches the tab, D wraps around", async () => {
  await withDocuments(async () => {
    const copy = await panel();
    click(find(copy.render(), "doc-tab-plan"));
    let root = copy.render();
    expect(activeTab(root)).toBe("plan");
    expect(markdownOf(find(root, "doc-body"))).toBe("New plan.");
    expect(texts(root)).not.toContain("Old plan.");
    key(root, "d");
    root = copy.render();
    expect(activeTab(root)).toBe("review");
    key(root, "d");
    expect(activeTab(copy.render())).toBe("spec");
  });
});

test("Documents: D while the edit form is open goes to the form, not the tabs", async () => {
  await withDocuments(async () => {
    const copy = await panel();
    click(find(copy.render(), "title"));
    expect(find(copy.render(), "editor")).toBeDefined();
    key(copy.render(), "d");
    expect(activeTab(copy.render())).toBe("spec");
  });
});

test("Documents: without document comments there is no zone and D does nothing", async () => {
  const copy = await panel();
  const root = copy.render();
  expect(find(root, "zone-documents")).toBeUndefined();
  env.calls.length = 0;
  expect(() => key(root, "d")).not.toThrow();
  expect(find(copy.render(), "zone-documents")).toBeUndefined();
  expect(writes()).toEqual([]);
});

test("Documents: another ticket starts on its first present kind", async () => {
  await withDocuments(async () => {
    const copy = await panel();
    click(find(copy.render(), "doc-tab-review"));
    share("bakers.selected", "SHOP-56");
    await flush();
    expect(activeTab(copy.render())).toBe("plan");
    share("bakers.selected", "SHOP-41");
    await flush();
    expect(activeTab(copy.render())).toBe("spec");
  });
});

test("Runs tab: the ticket's run; none says so", async () => {
  const copy = await panel();
  click(find(copy.render(), "tab-runs"));
  expect(texts(find(copy.render(), "runs"))).toEqual(["running", "Claude Code", "1h"]);
  reset();
  resetMod();
  env.shared["bakers.selected"] = "SHOP-56";
  const other = await panel();
  click(find(other.render(), "tab-runs"));
  expect(texts(find(other.render(), "runs"))).toEqual(["No runs yet"]);
});

test("the inspector has no Reviews group; the Review tab and Reviewers stay", async () => {
  const check = async (reviewTab: boolean) => {
    const copy = await panel();
    for (const width of [INSPECTOR_BESIDE_MIN, INSPECTOR_BESIDE_MIN - 1]) {
      const root = sized(copy, width);
      expect(find(root, "group-reviews")).toBeUndefined();
      expect(texts(root)).not.toContain("REVIEWS");
      expect(find(root, "prop-reviewers")).toBeDefined();
      expect(Boolean(find(root, "doc-tab-review"))).toBe(reviewTab);
    }
    return copy;
  };
  await check(false);
  await withDocuments(async () => {
    await store.refresh(); // the ticket is known: only a refresh has it read again
    const copy = await check(true);
    click(find(copy.render(), "doc-tab-review"));
    expect(activeTab(copy.render())).toBe("review");
    expect(markdownOf(find(copy.render(), "doc-body"))).toContain("Details.");
  });
});

test("Code shows branch and base; every link opens; Status says Frozen", async () => {
  await withDocuments(async () => {
    const root = (await panel()).render();
    expect(texts(find(root, "group-code"))).toEqual(["CODE", "shop-41-checkout-empty-cart · main"]);
    expect(texts(find(root, "group-links"))).toEqual(["LINKS", "MR !91"]);
    expect(texts(find(root, "group-status"))).toEqual([
      "STATUS",
      "Frozen",
      "Yes, 35m",
      "Unfreeze...",
    ]);
  });
});

// --- the Testing tab (HERDRAPP-50 AC7) ------------------------------------------------

const TEST_LINK = "https://shop-41.ddev.site/cart";

/** SHOP-41 labelled ready-to-test (when ready), with a testing instruction and a ddev link. */
async function withTesting<T>(
  fn: () => Promise<T>,
  o: { ready?: boolean; instruction?: boolean } = {},
) {
  const row: any = list.find((t: any) => t.id === "u41");
  const before = { labels: row.labels, comments: read.u41.comments, links: read.u41.links };
  if (o.ready !== false) row.labels = [...row.labels, "ready-to-test"];
  if (o.instruction !== false)
    read.u41.comments = [
      ...before.comments,
      {
        id: "ti1",
        type: "testing_instruction",
        author: "Claude Code",
        created: new Date(Date.now() - 60000).toISOString(),
        body: "Open the cart and check out.",
      },
    ];
  read.u41.links = [...before.links, { uri: TEST_LINK, title: "Preview" }];
  try {
    return await fn();
  } finally {
    row.labels = before.labels;
    read.u41.comments = before.comments;
    read.u41.links = before.links;
  }
}

const shownTab = (root: any) =>
  ["overview", "testing", "runs"].find((k) => find(root, `tab-${k}`)?.calls.border_b_2);

test("AC7: without ready-to-test the tabs are Overview and Runs, no Testing", async () => {
  await withTesting(
    async () => {
      const copy = await panel();
      const root = copy.render();
      expect(texts(find(root, "ticket-tabs"))).toEqual(["Overview", "Runs"]);
      key(root, "t");
      expect(find(copy.render(), "testing")).toBeUndefined();
      expect(shownTab(copy.render())).toBe("runs");
    },
    { ready: false },
  );
});

test("AC7: with ready-to-test the tabs Overview, Testing and Runs; Testing shows the instruction and test links", async () => {
  await withTesting(async () => {
    const copy = await panel();
    let root = copy.render();
    expect(texts(find(root, "ticket-tabs"))).toEqual(["Overview", "Testing", "Runs"]);
    expect(shownTab(root)).toBe("overview");
    expect(find(root, "testing")).toBeUndefined();
    click(find(root, "tab-testing"));
    root = copy.render();
    expect(shownTab(root)).toBe("testing");
    expect(find(root, "zone-description")).toBeUndefined();
    expect(find(root, "group-properties")).toBeUndefined();
    expect(find(root, "doc-header")).toBeDefined();
    expect(markdownOf(find(root, "testing"))).toBe("Open the cart and check out.");
    expect(texts(find(root, "testing-links"))).toEqual(["TEST LINKS", "Preview"]);
    env.calls.length = 0;
    click(find(root, "testing-link-0"));
    expect(env.calls.find((c) => c.fn === "exec")?.args).toEqual(["open", [TEST_LINK]]);
    click(find(copy.render(), "tab-overview"));
    expect(shownTab(copy.render())).toBe("overview");
    expect(writes()).toEqual([]);
  });
});

test("AC7: T goes through the tabs: Overview, Testing, Runs and back", async () => {
  await withTesting(async () => {
    const copy = await panel();
    key(copy.render(), "t");
    expect(shownTab(copy.render())).toBe("testing");
    key(copy.render(), "t");
    expect(shownTab(copy.render())).toBe("runs");
    key(copy.render(), "t");
    expect(shownTab(copy.render())).toBe("overview");
  });
});

test("AC7: no instruction yet says so", async () => {
  await withTesting(
    async () => {
      const copy = await panel();
      click(find(copy.render(), "tab-testing"));
      expect(texts(find(copy.render(), "testing"))).toContain("Nothing to test yet.");
    },
    { instruction: false },
  );
});

test("AC7: when ready-to-test goes away, the panel shows the Overview", async () => {
  const row: any = list.find((t: any) => t.id === "u41");
  await withTesting(async () => {
    const copy = await panel();
    click(find(copy.render(), "tab-testing"));
    expect(shownTab(copy.render())).toBe("testing");
    row.labels = row.labels.filter((l: string) => l !== "ready-to-test");
    await refreshed();
    const root = copy.render();
    expect(texts(find(root, "ticket-tabs"))).toEqual(["Overview", "Runs"]);
    expect(find(root, "testing")).toBeUndefined();
    expect(find(root, "zone-description")).toBeDefined();
  });
});

test("F5: once ready-to-test went away, its return keeps the Overview until Testing is chosen", async () => {
  const row: any = list.find((t: any) => t.id === "u41");
  await withTesting(async () => {
    const copy = await panel();
    click(find(copy.render(), "tab-testing"));
    const labels = row.labels;
    row.labels = labels.filter((l: string) => l !== "ready-to-test");
    await refreshed();
    expect(shownTab(copy.render())).toBe("overview");
    row.labels = labels;
    await refreshed();
    const root = copy.render();
    expect(texts(find(root, "ticket-tabs"))).toEqual(["Overview", "Testing", "Runs"]);
    expect(shownTab(root)).toBe("overview");
  });
});

// --- F4: every region the panel draws follows PANEL_PLACEMENT, not only canvas and inspector ----

test("F4: Properties are drawn in the placement's order of fields", async () => {
  const { context } = await import("../../../mods/bakers/ticket/presenter/context.js");
  const copy = await panel();
  const props = context(copy.inner.doc.detail, {
    terminal: null,
    reason: null,
    now: Date.now(),
    activity: [],
    activityServed: true,
  }).properties;
  expect(props.map((p: any) => p.field)).toEqual(PANEL_PLACEMENT.properties);
  const labels = props.map((p: any) => p.label);
  const drawn = texts(find(copy.render(), "properties")).filter((t) => labels.includes(t));
  expect(drawn).toEqual(labels);
});

test("F4: the document tabs are drawn in the placement's order", async () => {
  await withDocuments(async () => {
    const at = new Date(Date.now() - 600000).toISOString();
    read.u41.comments = [
      ...read.u41.comments,
      { id: "d5", type: "test", author: "Claude Code", created: at, body: "The test plan." },
    ];
    const root = (await panel()).render();
    const tabs: string[] = [];
    walk(find(root, "zone-documents"), (n: any) => {
      if (/^doc-tab-/.test(n?.calls?.id?.[0] ?? "")) tabs.push(texts(n).join(" "));
    });
    expect(tabs).toEqual(PANEL_PLACEMENT.documents);
  });
});

test("F4: the ticket's tabs and the Testing tab's parts are drawn in the placement's order", async () => {
  await withTesting(async () => {
    const copy = await panel();
    expect(texts(find(copy.render(), "ticket-tabs"))).toEqual(PANEL_PLACEMENT.tabs);
    click(find(copy.render(), "tab-testing"));
    // The instruction is a Markdown view, the links a list with its own id.
    const drawn: string[] = [];
    walk(find(copy.render(), "testing"), (n: any) => {
      if (n.kind === "markdown") drawn.push("Instruction");
      else if (n?.calls?.id?.[0] === "testing-links") drawn.push("Test links");
    });
    expect(drawn).toEqual(PANEL_PLACEMENT.testing);
  });
});

// --- More: Description and Acceptance criteria shortened -------------------------------

test("a long description shows its start and More; More shows all and Less folds it again", async () => {
  const before = read.u41.description;
  read.u41.description = Array.from({ length: 12 }, (_, i) => `Line ${i + 1}`).join("\n");
  try {
    const copy = await panel();
    let root = copy.render();
    expect(markdownOf(find(root, "section-description"))).toBe(
      Array.from({ length: 8 }, (_, i) => `Line ${i + 1}`).join("\n"),
    );
    expect(texts(find(root, "more-description"))).toEqual(["More"]);
    click(find(root, "more-description"));
    root = copy.render();
    expect(markdownOf(find(root, "section-description"))).toBe(read.u41.description);
    expect(texts(find(root, "more-description"))).toEqual(["Less"]);
    click(find(root, "more-description"));
    expect(texts(find(copy.render(), "more-description"))).toEqual(["More"]);
    expect(writes()).toEqual([]);
  } finally {
    read.u41.description = before;
  }
});

test("a short description and acceptance have no More", async () => {
  const root = (await panel()).render();
  expect(find(root, "more-description")).toBeUndefined();
  expect(find(root, "more-acceptance")).toBeUndefined();
});

test("AC7: the ticket's project stands above its header and opens the project", async () => {
  env.layout = bakersLayout(structuredClone(main));
  const copy = await panel();
  const link = find(copy.render(), "ticket-project");
  expect(texts(link)).toEqual(["‹ acme-shop"]);
  const all = texts(copy.render());
  expect(all.indexOf("‹ acme-shop")).toBeLessThan(all.indexOf("SHOP-41"));
  env.calls.length = 0;
  link.calls.on_click[0]({}, { notify() {} });
  await flush(1);
  expect(env.shared["bakers.project"]).toBe("p1");
  expect(runs()).toContainEqual(["layout.select", { stack: "panel-body", child: "project" }]);
});

test("a ticket whose project's name is not known still leads to its project", async () => {
  activeSpace();
  backend();
  const real = env.fetch;
  env.fetch = (url: string, opts?: any) =>
    url.includes("/bb_project/bb_project")
      ? Promise.resolve(new Response("nope", { status: 500 }))
      : real(url, opts);
  env.shared["bakers.selected"] = "SHOP-41";
  const copy = mount(await load("bakers/main.js"), { view: "ticket.context" });
  await flush();
  expect(texts(find(copy.render(), "ticket-project"))).toEqual(["‹ Project"]);
});

test("AC7: a ticket that fails to load still leads back to its project", async () => {
  activeSpace();
  env.layout = bakersLayout(structuredClone(main));
  backend();
  await store.ready();
  const real = env.fetch;
  env.fetch = (url: string, opts?: any) =>
    url.includes("/bb_ticket/")
      ? Promise.resolve(new Response("nope", { status: 500 }))
      : real(url, opts);
  env.shared["bakers.selected"] = "SHOP-41";
  const copy = mount(await load("bakers/main.js"), { view: "ticket.context" });
  await flush();
  const root = copy.render();
  expect(texts(root)).toEqual([
    "‹ acme-shop",
    "SHOP-41: HTTP 500: bb_ticket/bb_ticket/u41",
    "Retry",
  ]);
  click(find(root, "ticket-project"));
  await flush(1);
  expect(env.shared["bakers.project"]).toBe("p1");
});

test("a change made elsewhere in the mod shows in the panel once its ticket is read", async () => {
  const row: any = list.find((t) => t.id === "u56");
  env.shared["bakers.selected"] = "SHOP-56";
  const copy = await panel();
  row.state = "working";
  try {
    store.requestTicket("SHOP-56");
    await store.serveRequested();
    await flush();
    expect(texts(find(copy.render(), "state-pill"))).toContain("working");
    // it shows what was read; nothing is read again while nothing changes
    env.calls.length = 0;
    fireTimers();
    await flush();
    expect(fetched()).toEqual([]);
  } finally {
    row.state = "plan";
  }
});

// --- The panel waits for a signal, it does not check on a timer ---------------------------------

const signals: any = await import("../../../mods/bakers/core/signal.js");
const tabs: any = await import("../../../mods/bakers/ticket/tabs.js");
const ticketRequests = (id: string) =>
  fetched().filter((u) => u.includes(`/bb_ticket/bb_ticket/${id}`)).length;
const activityRequests = () => fetched().filter((u) => u.includes("bb_activity")).length;

test("the panel registers no repeating timer", async () => {
  await panel();
  expect(env.timers.filter((t) => t.every)).toEqual([]);
});

test("opening the panel reads the ticket and its activity once each", async () => {
  await panel();
  // by its identifier: the list that has its uuid is read at the same time
  const own = /bb_ticket\?filter\[f0\]\[condition\]\[path\]=identifier&.*\[operator\]==&/;
  expect(fetched().filter((u) => own.test(u))).toHaveLength(1);
  expect(ticketRequests("u41")).toBe(0);
  expect(activityRequests()).toBe(1);
});

test("a ticket is read when it is first selected, and once more after a refresh", async () => {
  const copy = await panel();
  env.calls.length = 0;
  for (const id of ["SHOP-56", "SHOP-41", "SHOP-56"]) {
    tabs.selectTicket(id);
    await flush();
    expect(texts(find(copy.render(), "doc-header"))[0]).toBe(id);
  }
  expect(ticketRequests("u56")).toBe(1);
  expect(ticketRequests("u41")).toBe(0);
  expect(activityRequests()).toBe(1); // SHOP-56's, none for its read's own rise
  tabs.selectTicket("SHOP-41");
  await flush();
  await store.refresh();
  await flush();
  env.calls.length = 0;
  const release = holdDetail();
  tabs.selectTicket("SHOP-56");
  await flush();
  expect(find(copy.render(), "section-description")).toBeDefined(); // the known data meanwhile
  release();
  await flush();
  expect(ticketRequests("u56")).toBe(1);
  expect(activityRequests()).toBe(0); // the refresh brought nothing new
});

/** The tickets whose activity was requested, in order. */
const activityOf = () =>
  fetched()
    .filter((u) => u.includes("bb_activity"))
    .map((u) => /SHOP-\d+/.exec(u)?.[0]);

test("a known ticket shows its known activity; only a changed one reads it again", async () => {
  const copy = await panel(true, moved);
  tabs.selectTicket("SHOP-56");
  await flush();
  expect(activityOf()).toEqual(["SHOP-41", "SHOP-56"]);
  env.calls.length = 0;
  for (const [id, entry] of [
    ["SHOP-41", "draft to working"],
    ["SHOP-56", "draft to plan"],
  ]) {
    tabs.selectTicket(id);
    await flush();
    expect(activity(copy)).toBe(entry);
  }
  expect(activityOf()).toEqual([]);
  // SHOP-41 changes while SHOP-56 shows: its activity is read once it shows again, once
  const before = read.u41.priority;
  read.u41.priority = 3;
  try {
    store.requestTicket("SHOP-41");
    await store.serveRequested();
    await flush();
    expect(activityOf()).toEqual([]);
    for (const id of ["SHOP-41", "SHOP-56", "SHOP-41"]) {
      tabs.selectTicket(id);
      await flush();
    }
    expect(activityOf()).toEqual(["SHOP-41"]);
  } finally {
    read.u41.priority = before;
  }
});

test("the activity of a ticket left before its first read was over is not read twice", async () => {
  await panel();
  env.calls.length = 0;
  const release = holdDetail();
  tabs.selectTicket("SHOP-56");
  await flush();
  tabs.selectTicket("SHOP-41");
  await flush();
  release();
  await flush();
  tabs.selectTicket("SHOP-56");
  await flush();
  expect(activityOf()).toEqual(["SHOP-56"]);
});

test("an activity that could not be read is tried again on the next selection, not by signals", async () => {
  const copy = await panel(true, moved);
  const serve = env.fetch;
  env.fetch = async (url: string, opts?: any) =>
    String(url).includes("bb_activity") ? new Response("down", { status: 500 }) : serve(url, opts);
  env.calls.length = 0;
  tabs.selectTicket("SHOP-56");
  await flush();
  signals.signal();
  await flush();
  expect(activityOf()).toEqual(["SHOP-56"]);
  env.fetch = serve;
  tabs.selectTicket("SHOP-41");
  await flush();
  tabs.selectTicket("SHOP-56");
  await flush();
  expect(activityOf()).toEqual(["SHOP-56", "SHOP-56"]);
  expect(activity(copy)).toBe("draft to plan");
});

test("a refresh reads the activity again only when the ticket changed", async () => {
  await panel();
  env.calls.length = 0;
  await store.refresh();
  await flush();
  expect(ticketRequests("u41")).toBe(1);
  expect(activityRequests()).toBe(0);
  const before = read.u41.priority;
  read.u41.priority = 3;
  try {
    store.requestTicket("SHOP-41");
    await store.serveRequested();
    await flush();
    expect(activityRequests()).toBe(1);
  } finally {
    read.u41.priority = before;
  }
});

test("a ticket that cannot be read is not read again by signals; Retry reads it", async () => {
  const copy = await panel();
  const serve = env.fetch;
  env.fetch = (url: string, opts?: any) =>
    url.includes("/bb_ticket/bb_ticket/u56")
      ? Promise.resolve(new Response("nope", { status: 500 }))
      : serve(url, opts);
  env.calls.length = 0;
  tabs.selectTicket("SHOP-56");
  await flush();
  expect(ticketRequests("u56")).toBe(1);
  for (let i = 0; i < 5; i++) {
    signals.signal();
    await flush(3);
  }
  expect(ticketRequests("u56")).toBe(1);
  const root = copy.render();
  expect(texts(find(root, "failure"))[0]).toContain("HTTP 500");
  env.fetch = serve;
  click(find(root, "retry"));
  await flush();
  expect(ticketRequests("u56")).toBe(2);
  expect(find(copy.render(), "failure")).toBeUndefined();
  expect(find(copy.render(), "section-description")).toBeDefined();
});

test("a known ticket that cannot be read again keeps its data and shows why, with Retry", async () => {
  const copy = await panel();
  const serve = env.fetch;
  env.fetch = (url: string, opts?: any) =>
    url.includes("/bb_ticket/bb_ticket/u41")
      ? Promise.resolve(new Response("nope", { status: 500 }))
      : serve(url, opts);
  store.requestTicket("SHOP-41");
  await store.serveRequested();
  await flush();
  const root = copy.render();
  expect(find(root, "section-description")).toBeDefined();
  expect(texts(find(root, "failure"))[0]).toContain("HTTP 500");
  env.fetch = serve;
  click(find(root, "retry"));
  await flush();
  expect(find(copy.render(), "failure")).toBeUndefined();
});

/** Selects the ticket in an overlay's call, which closes it: the reads wait for the status block. */
async function selectInOverlay(id: string) {
  asCopy("overlay", () => mount(class {}, { overlay: "overlay-1" }));
  await hostCall("overlay", () => tabs.selectTicket(id));
  retire("overlay");
}

/** One activity entry each: SHOP-41 moved to working, SHOP-56 to plan. */
const moved = {
  jsonapi: {
    activity: [
      ["u41", "working"],
      ["u56", "plan"],
    ].map(([ticket, new_state]) => ({
      id: `a-${ticket}`,
      ticket,
      kind: "status_changed",
      previous_state: "draft",
      new_state,
      created: new Date(NOW).toISOString(),
    })),
  },
};
const header = (copy: any) => texts(find(copy.render(), "doc-header"))[0];
const activity = (copy: any) => texts(find(copy.render(), "activity"))[1];

test("reads an overlay left for a ticket left meanwhile do not touch the ticket that shows", async () => {
  const copy = await panel(true, moved);
  await selectInOverlay("SHOP-56");
  expect(header(copy)).toBe("SHOP-56");
  tabs.selectTicket("SHOP-41");
  await flush();
  expect(activity(copy)).toBe("draft to working");
  env.calls.length = 0;
  signals.takeWork(cx());
  await flush();
  expect(header(copy)).toBe("SHOP-41");
  expect(activity(copy)).toBe("draft to working");
  expect(fetched()).toEqual([]);
});

test("a change is not missed while reads for a ticket left meanwhile were waiting", async () => {
  await panel();
  await selectInOverlay("SHOP-56");
  tabs.selectTicket("SHOP-41");
  await flush();
  const serve = env.fetch;
  env.fetch = (url: string, opts?: any) =>
    url.includes("/bb_ticket/bb_ticket/u56") ? new Promise(() => {}) : serve(url, opts);
  signals.takeWork(cx());
  await flush();
  env.calls.length = 0;
  const before = read.u41.priority;
  read.u41.priority = 3;
  try {
    store.requestTicket("SHOP-41");
    await store.serveRequested();
    await flush();
    expect(
      fetched().filter((u) => u.includes("bb_activity") && u.includes("SHOP-41")),
    ).toHaveLength(1);
  } finally {
    read.u41.priority = before;
  }
});

test("an activity answered after another ticket was selected in an overlay is not drawn there", async () => {
  const copy = await panel(true, moved);
  const serve = env.fetch;
  let release = () => {};
  const gate = new Promise<void>((r) => (release = r));
  env.fetch = async (url: string, opts?: any) => {
    if (String(url).includes("bb_activity")) await gate;
    return serve(url, opts);
  };
  tabs.selectTicket("SHOP-56");
  await flush();
  await selectInOverlay("SHOP-57"); // its own activity read still waits for the status block
  release();
  await flush();
  expect(header(copy)).toBe("SHOP-57");
  expect(activity(copy)).toBeUndefined();
  env.calls.length = 0;
  signals.takeWork(cx());
  await flush();
  expect(activityOf()).toEqual(["SHOP-57"]);
});

test("the panel rests while nothing changes", async () => {
  await panel();
  const v = signals.version();
  await flush();
  expect(signals.version()).toBe(v);
  signals.signal();
  await flush();
  expect(signals.version()).toBe(v + 1);
});

test("a save in the panel reads its ticket once before the write and once after", async () => {
  const { asCopy }: any = await import("../../harness");
  const Bakers = await load("bakers/main.js");
  const copy = await panel();
  asCopy("status", () => mount(Bakers, { view: "shell.status" })); // the window reads too
  await flush();
  env.calls.length = 0;
  click(find(copy.render(), "label-x-checkout"));
  await flush();
  expect(writes()).toHaveLength(1);
  expect(ticketRequests("u41")).toBe(2);
  expect(copy.inner.saving.size).toBe(0);
  env.calls.length = 0;
  click(find(copy.render(), "title"));
  copy.inner.doc.editor.inputs.input("title").type("Another title");
  key(copy.render(), "cmd-enter");
  await flush();
  expect(writes()).toHaveLength(1);
  const order = env.calls.map((c) => (c.fn === "exec" ? "write" : String(c.args[0])));
  const after = order.slice(order.lastIndexOf("write"));
  expect(after.filter((u) => u.includes("/bb_ticket/bb_ticket/u41"))).toHaveLength(1);
});

test("a label's removal is over only once the ticket was read after it", async () => {
  const copy = await panel();
  let release = () => {};
  const gate = new Promise<void>((r) => (release = r));
  const serve = env.fetch;
  env.fetch = async (url: string, opts?: any) => {
    if (writes().length && url.includes("/bb_ticket/bb_ticket/u41")) await gate;
    return serve(url, opts);
  };
  click(find(copy.render(), "label-x-checkout"));
  await flush();
  expect(writes()).toHaveLength(1);
  expect(copy.inner.saving.has("labels")).toBe(true);
  release();
  await flush();
  expect(copy.inner.saving.size).toBe(0);
});
