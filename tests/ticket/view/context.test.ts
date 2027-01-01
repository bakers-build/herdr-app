import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { bakersLayout } from "../../../scripts/layout.js";
import {
  activeSpace,
  backend,
  list,
  live,
  mountTicket,
  read,
  NOW,
  resetMod,
  settled,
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
  mount,
  reset,
  retire,
  runs,
  texts,
  tools,
  walk,
} from "../../harness";

const { share }: any = await import("../../../mods/bakers/core/signal.js");

const left: any = await import("../../../mods/bakers/core/left.js");
const actions: any = await import("../../../mods/bakers/core/actions.js");
const store: any = await import("../../../mods/bakers/ticket/store.js");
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
  await store.getStore().refresh();
  await flush();
}

/** The middle and the Properties, as one tree, on the selected ticket, SHOP-41 unless a test selected another; none when select is false. */
async function panel(select = true, extra: Record<string, unknown> = {}) {
  activeSpace();
  backend({ bakers_ticket_update: {}, bakers_ticket_classify: {}, ...extra });
  if (select) env.shared["bakers.selected"] ??= "SHOP-41";
  env.focused = { space: "s1", tab: "t0", pane: "p1" };
  return (await mountTicket()).copy();
}

/** The ticket the middle drew last, as it publishes it. */
const drawn = (copy: any): any => {
  copy.render();
  return env.shared["bakers.panelTicket"];
};

test("it follows the selected ticket", async () => {
  expect(drawn(await panel())).toEqual({ id: "SHOP-41", state: "working" });
});

test("a leftover ticket tab in front does not move the panel off the selection", async () => {
  env.shared["bakers.selected"] = "SHOP-56";
  const copy = await panel();
  env.spaces[0].tabs.push({ id: "t5", name: "SHOP-41 working", index: 2, active: true });
  env.focused = { space: "s1", tab: "t5", pane: "p1" };
  expect(drawn(copy)).toEqual({ id: "SHOP-56", state: "plan" });
});

test("nothing selected says so", async () => {
  const copy = await panel(false);
  expect(texts(copy.render())).toEqual(["No ticket selected", "No ticket selected"]);
});

/** Herdr's layout with the panel shown on its ticket child. */
function onTicket() {
  env.layout = bakersLayout(main);
  findNode(env.layout, "center").active = "detail-ticket";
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
    expect(find(s, id).calls.text_size).toEqual([12]);
  }
  onTicket();
  env.calls.length = 0;
  click(find(s, "show-agent"));
  expect(await settled()).toEqual(["t7"]);
});

test("Show agent never opens a tab; it shows the run beside the ticket, also a hidden one, and focuses it", async () => {
  env.shared["bakers.selected"] = "SHOP-56";
  env.shared["bakers.sideHidden"] = true;
  env.terminals = [live("t9", "SHOP-56")];
  const copy = await panel();
  env.calls.length = 0;
  click(find(copy.render(), "show-agent"));
  expect(runs().some(([c]) => c === "tab.new")).toBe(false);
  expect(await settled()).toEqual(["t9"]);
  expect(findNode(env.layout, "panel").hidden).toBe(false);
  expect(findNode(env.layout, "panel-body").active).toBe("run");
  expect(findNode(env.layout, "center").active).toBe("detail-ticket");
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
    "Recipe",
    "matt",
    "Estimate",
    "8h",
    "Spent",
    "None",
  ]);
  click(find(copy.render(), "code-toggle"));
  expect(findText(copy.render(), "shop-41-checkout-empty-cart").calls.font_family).toEqual([
    "Spline Sans Mono",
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

const markdownOf = (node: any) => {
  let text: string | undefined;
  walk(node, (n: any) => {
    if (text === undefined && n.kind === "markdown") text = n.arg?.text;
  });
  return text;
};

test("AC4: after a refresh, the panel shows the newest acceptance", async () => {
  const copy = await panel();
  expect(find(copy.render(), "zone-acceptance-criteria")).toBeUndefined();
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
    expect(markdownOf(find(copy.render(), "zone-acceptance-criteria"))).toBe("Saved.");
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

test("a selected ticket says it loads until its detail came; no other one shows meanwhile", async () => {
  const copy = await panel();
  const release = holdDetail();
  share("bakers.selected", "SHOP-56");
  await flush();
  const root = copy.render();
  expect(texts(root)).toContain("Loading...");
  expect(find(root, "zone-description")).toBeUndefined();
  release();
  await flush();
  expect(texts(copy.render())).not.toContain("Loading...");
  expect(drawn(copy).id).toBe("SHOP-56");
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
  expect(find(root, "zone-description")).toBeDefined();
  expect(texts(root)).not.toContain("Loading...");
  const reads = () => fetched().filter((u) => /bb_ticket\/bb_ticket\/[^/?]+(\?|$)/.test(u)).length;
  await flush(5);
  expect(reads()).toBe(1);
  release();
  await flush();
  expect(find(copy.render(), "zone-description")).toBeDefined();
  share("bakers.selected", "SHOP-41");
  await flush();
  share("bakers.selected", "SHOP-56");
  await flush();
  expect(reads()).toBe(1);
});

test("late results of the ticket left are not drawn into the new one", async () => {
  const copy = await panel();
  const release = holdDetail();
  share("bakers.selected", "SHOP-56");
  await flush();
  share("bakers.selected", "SHOP-41");
  release();
  await flush();
  expect(drawn(copy).id).toBe("SHOP-41");
});

test("a ticket outside the list opened before shows its cached detail at once", async () => {
  const copy = await panel();
  share("bakers.selected", "SHOP-49");
  await flush();
  expect(drawn(copy).id).toBe("SHOP-49");
  share("bakers.selected", "SHOP-41");
  await flush();
  const release = holdDetail();
  share("bakers.selected", "SHOP-49");
  await flush(1);
  const root = copy.render();
  expect(texts(root)).not.toContain("Loading SHOP-49...");
  expect(drawn(copy).id).toBe("SHOP-49");
  expect(find(root, "zone-description")).toBeDefined();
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
  expect(drawn(copy).id).toBe("SHOP-49");
  release();
  await flush();
});

const { cx }: any = await import("../../harness");

// HERDRAPP-50: the panel places the ticket like the web ticket page (ticket/placement.js).
const { PANEL_PLACEMENT, slug }: any = await import("../../../mods/bakers/ticket/placement.js");
/** SHOP-41 with comments of other types: two plans (the newer wins), a spec, a review, a summary. */
async function withDocuments<T>(fn: () => Promise<T>) {
  const before = read.u41.comments;
  const at = (min: number) => new Date(Date.now() - min * 60000).toISOString();
  read.u41.comments = [
    ...before,
    { id: "d1", type: "plan", author: "Claude Code", created: at(50), body: "Old plan." },
    { id: "d2", type: "spec", author: "Claude Code", created: at(40), body: "The spec." },
    { id: "d3", type: "plan", author: "Claude Code", created: at(30), body: "New plan." },
    { id: "d4", type: "review", author: "pg", created: at(20), body: "OK.\n\nDetails." },
    { id: "d5", type: "summary", author: "pg", created: at(10), body: "All done." },
    { id: "d6", type: "acceptance", author: "pg", created: at(5), body: "AC1 holds." },
  ];
  try {
    return await fn();
  } finally {
    read.u41.comments = before;
  }
}

test("the tabs draw the canvas zones in the placement's order, then the inspector its groups", async () => {
  await withDocuments(async () => {
    const copy = await panel();
    const drawn: string[] = [];
    for (const tab of ["description", "summary", "plan"]) {
      left.chooseLeft("ticket", tab);
      walk(copy.render(), (n: any) => {
        const id = n?.calls?.id?.[0];
        if (/^(zone|group)-/.test(id ?? "") && !drawn.includes(id)) drawn.push(id);
      });
    }
    const zones = drawn.filter((id) => id.startsWith("zone-"));
    const groups = drawn.filter((id) => id.startsWith("group-"));
    expect([...zones, ...groups]).toEqual([
      ...[...PANEL_PLACEMENT.canvas, ...PANEL_PLACEMENT.documents].map(
        (i: string) => `zone-${slug(i)}`,
      ),
      ...PANEL_PLACEMENT.inspector.map((i: string) => `group-${slug(i)}`),
    ]);
  });
});

test("Plan and Summary show the newest comment of their type, with who wrote it and when", async () => {
  await withDocuments(async () => {
    const copy = await panel();
    left.chooseLeft("ticket", "plan");
    expect(texts(find(copy.render(), "zone-plan"))).toEqual(["Claude Code", "plan", "30m"]);
    expect(markdownOf(find(copy.render(), "zone-plan"))).toBe("New plan.");
    expect(find(copy.render(), "zone-description")).toBeUndefined();
    left.chooseLeft("ticket", "summary");
    expect(markdownOf(find(copy.render(), "zone-summary"))).toBe("All done.");
  });
});

test("the middle holds no input and no button that edits", async () => {
  const kinds: string[] = [];
  walk((await panel()).render(), (n) => kinds.push(n.kind));
  expect(kinds.filter((k) => /input|textarea/i.test(k))).toEqual([]);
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

test("F4: Properties are drawn in the placement's order of fields", async () => {
  const { context } = await import("../../../mods/bakers/ticket/presenter/context.js");
  const copy = await panel();
  const props = context(copy.inner.doc.detail, {
    terminal: null,
    reason: null,
    now: Date.now(),
  }).properties;
  expect(props.map((p: any) => p.field)).toEqual(PANEL_PLACEMENT.properties);
  const labels = props.map((p: any) => p.label);
  const drawn = texts(find(copy.render(), "properties")).filter((t) => labels.includes(t));
  expect(drawn).toEqual(labels);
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
    expect(drawn(copy)).toEqual({ id: "SHOP-56", state: "working" });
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

test("the panel registers no repeating timer", async () => {
  await panel();
  expect(env.timers.filter((t) => t.every)).toEqual([]);
});

test("opening the panel reads the ticket once", async () => {
  await panel();
  // by its identifier: the list that has its uuid is read at the same time
  const own = /bb_ticket\?filter\[f0\]\[condition\]\[path\]=identifier&.*\[operator\]==&/;
  expect(fetched().filter((u) => own.test(u))).toHaveLength(1);
  expect(ticketRequests("u41")).toBe(0);
  expect(fetched().filter((u) => u.includes("bb_activity"))).toEqual([]); // drawn nowhere
});

test("a ticket is read when it is first selected, and once more after a refresh", async () => {
  const copy = await panel();
  env.calls.length = 0;
  for (const id of ["SHOP-56", "SHOP-41", "SHOP-56"]) {
    tabs.openTicket(id);
    await flush();
    expect(drawn(copy).id).toBe(id);
  }
  expect(ticketRequests("u56")).toBe(1);
  expect(ticketRequests("u41")).toBe(0);
  tabs.openTicket("SHOP-41");
  await flush();
  await store.getStore().refresh();
  await flush();
  env.calls.length = 0;
  const release = holdDetail();
  tabs.openTicket("SHOP-56");
  await flush();
  expect(find(copy.render(), "zone-description")).toBeDefined(); // the known data meanwhile
  release();
  await flush();
  expect(ticketRequests("u56")).toBe(1);
});

test("a ticket that cannot be read is not read again by signals; Retry reads it", async () => {
  const copy = await panel();
  const serve = env.fetch;
  env.fetch = (url: string, opts?: any) =>
    url.includes("/bb_ticket/bb_ticket/u56")
      ? Promise.resolve(new Response("nope", { status: 500 }))
      : serve(url, opts);
  env.calls.length = 0;
  tabs.openTicket("SHOP-56");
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
  expect(find(copy.render(), "zone-description")).toBeDefined();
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
  expect(find(root, "zone-description")).toBeDefined();
  expect(texts(find(root, "failure"))[0]).toContain("HTTP 500");
  env.fetch = serve;
  click(find(root, "retry"));
  await flush();
  expect(find(copy.render(), "failure")).toBeUndefined();
});

/** Selects the ticket in an overlay's call, which closes it: the reads wait for the status block. */
async function selectInOverlay(id: string) {
  asCopy("overlay", () => mount(class {}, { overlay: "overlay-1" }));
  await hostCall("overlay", () => tabs.openTicket(id));
  retire("overlay");
}

test("reads an overlay left for a ticket left meanwhile do not touch the ticket that shows", async () => {
  const copy = await panel();
  await selectInOverlay("SHOP-56");
  expect(texts(copy.render())).toContain("Loading...");
  tabs.openTicket("SHOP-41");
  await flush();
  env.calls.length = 0;
  signals.takeWork(cx());
  await flush();
  expect(drawn(copy).id).toBe("SHOP-41");
  expect(fetched()).toEqual([]);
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
