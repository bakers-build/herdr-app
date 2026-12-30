import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { activeSpace, backend, list as shop, live, NOW, resetMod } from "../../fixtures/shop";
import {
  asCopy,
  click,
  closingCopy,
  cx,
  env,
  find,
  findText,
  flush,
  hostCall,
  counted,
  key,
  liveCopy,
  load,
  mount,
  reset,
  retire,
  runs,
  texts,
  fetched,
  fireTimers,
  walk,
} from "../../harness";

const { share }: any = await import("../../../mods/bakers/core/signal.js");

const actions: any = await import("../../../mods/bakers/core/actions.js");

beforeEach(() => {
  reset();
  resetMod();
  setSystemTime(new Date(NOW)); // ages do not depend on how long the suite has run
});

afterEach(() => setSystemTime());

const DEFAULT = { myRuns: false, mine: false, state: "open", label: null, type: null };

async function list(patch: any = { myRuns: true }, jsonapi: any = {}) {
  activeSpace();
  backend({ jsonapi });
  env.shared["bakers.filter"] = { ...DEFAULT, ...patch };
  const Bakers = await load("bakers/main.js");
  const copy = mount(Bakers, { view: "ticket.list" });
  await flush();
  return copy;
}

/** My runs with two rows: SHOP-41, then SHOP-56, whose run on my runner started 12 min ago. */
const listOfTwo = () =>
  list(undefined, {
    tickets: shop.map((t) =>
      t.id === "u56"
        ? {
            ...t,
            runs: [
              {
                id: "r56",
                state: "running",
                agent: "claude",
                started_at: new Date(NOW - 12 * 60000).toISOString(),
                closed: false,
                runner: "c1",
              },
            ],
          }
        : t,
    ),
  });

test("header: filter, Refresh, ... and New ticket as drawn; the filter bar below", async () => {
  const root = (await list()).render();
  expect(find(root, "view-menu")).toBeUndefined();
  const filter = find(root, "filter");
  expect(filter.calls.w).toEqual([220]);
  expect(filter.calls.h).toEqual([28]);
  const input = filter.nodes.find((n: any) => n.kind === "Input");
  expect(input.arg.placeholder).toBe("Filter, / focuses");
  expect(texts(find(root, "refresh"))).toEqual(["Refresh"]);
  expect(texts(find(root, "list-menu"))).toEqual(["..."]);
  const create = find(root, "new-ticket");
  expect(texts(create)).toEqual(["New ticket"]);
  expect(create.calls.bg).toEqual(["solid"]);
  expect(create.calls.px).toEqual([12]);
  expect(texts(find(root, "filter-bar"))).toEqual([
    "Projects: all",
    "My runs",
    "1",
    "Mine",
    "0",
    "State: Open",
    "Label: any",
    "Type: any",
    "Clear",
  ]);
});

test("My runs lists only the ticket with a run on my runner, not a plan to approve", async () => {
  const root = (await list()).render();
  expect(find(root, "row-SHOP-41")).toBeDefined();
  expect(find(root, "row-SHOP-56")).toBeUndefined();
});

const waits = () => live("t7", "SHOP-41", { status: "blocked", report: { kind: "question" } });

test("cards as drawn, 8 px apart, no table columns", async () => {
  env.terminals = [waits()];
  const root = (await list({})).render();
  expect(find(root, "columns")).toBeUndefined();
  expect(find(root, "rows").calls.gap).toEqual([8]);
  const r41 = find(root, "row-SHOP-41");
  expect(texts(r41)).toEqual([
    "SHOP-41",
    "working",
    "bug",
    "1h",
    "Checkout fails with an empty cart",
    "Asked a question",
    "Question",
    "checkout",
    "Claude Code needs you",
  ]);
  expect(r41.calls.px).toEqual([12]);
  expect(r41.calls.py).toEqual([10]);
  const why = findText(r41, "Asked a question");
  expect(why.calls.text_color).toEqual(["blocked"]);
  expect(why.calls.font_semibold).toBeDefined();
  expect(texts(find(root, "row-SHOP-56"))).toEqual([
    "SHOP-56",
    "plan",
    "",
    "",
    "Show delivery date on the product page",
    "No active run, no runner",
  ]);
});

test("a card's reason line follows the run terminal without a request", async () => {
  const copy = await list({});
  expect(texts(find(copy.render(), "row-SHOP-41"))).not.toContain("Waits for you");
  const before = fetched().length;
  env.terminals = [live("t7", "SHOP-41", { status: "blocked" })];
  expect(texts(find(copy.render(), "row-SHOP-41"))).toContain("Waits for you");
  await flush();
  expect(fetched().length).toBe(before);
});

test("in every view a card shows its why only while the ticket needs you", async () => {
  env.terminals = [waits()];
  const root = (await list({})).render();
  expect(texts(find(root, "row-SHOP-41"))).toContain("Asked a question");
  expect(texts(find(root, "row-SHOP-57"))).toEqual([
    "SHOP-57",
    "qualification",
    "",
    "",
    "Q one",
    "No active run, no runner",
  ]);
});

test("the selected card has the accent outline, the selected background and its selection state", async () => {
  const root = (await list()).render();
  const r41 = find(root, "row-SHOP-41");
  expect(r41.calls.border_color).toEqual(["accent"]);
  expect(r41.calls.border).toEqual([2]);
  expect(r41.calls.bg).toEqual(["selected"]);
  expect(r41.calls.selected).toEqual([true]);
  expect(env.shared["bakers.selected"]).toBe("SHOP-41");
});

const PANEL_SHOW = [
  ["layout.select", { stack: "panel-body", child: "ticket" }],
  ["layout.show", { id: "panel" }],
];

test("Down moves the selection and the panel follows; Enter shows the ticket in the panel", async () => {
  const copy = await listOfTwo();
  key(copy.render(), "down");
  expect(env.shared["bakers.selected"]).toBe("SHOP-56");
  key(copy.render(), "up");
  expect(env.shared["bakers.selected"]).toBe("SHOP-41");
  env.calls.length = 0;
  key(copy.render(), "enter");
  expect(runs()).toEqual(PANEL_SHOW);
  expect(env.shared["bakers.preview"]).toBeUndefined();
});

test("cmd-Enter and double-click show the ticket in the panel, no tab", async () => {
  const copy = await listOfTwo();
  key(copy.render(), "cmd-enter");
  expect(runs()).toEqual(PANEL_SHOW);
  env.calls.length = 0;
  click(find(copy.render(), "row-SHOP-56"), { click_count: 2 });
  expect(env.shared["bakers.selected"]).toBe("SHOP-56");
  expect(runs()).toEqual(PANEL_SHOW);
  expect(runs().some((r) => r[0] === "tab.new")).toBe(false);
});

test("a selection made outside the list (goto, create) survives a refresh of its rows", async () => {
  const copy = await listOfTwo();
  env.shared["bakers.selected"] = "SHOP-70";
  copy.render();
  expect(env.shared["bakers.selected"]).toBe("SHOP-70");
  expect(copy.inner.selected).toBe("SHOP-70");
  key(copy.render(), "down");
  expect(env.shared["bakers.selected"]).toBe("SHOP-56");
});

test("a single click selects a row", async () => {
  const copy = await listOfTwo();
  click(find(copy.render(), "row-SHOP-56"));
  expect(env.shared["bakers.selected"]).toBe("SHOP-56");
  expect(runs()).toEqual([]);
});

test("/ focuses the filter; typing filters; Esc clears it", async () => {
  const copy = await list({});
  key(copy.render(), "/");
  expect(copy.inner.filter.focused).toBe(true);
  copy.inner.filter.handlers.focus({}, {});
  copy.inner.filter.type("delivery");
  let root = copy.render();
  expect(find(root, "row-SHOP-56")).toBeDefined();
  expect(find(root, "row-SHOP-41")).toBeUndefined();
  key(root, "escape");
  root = copy.render();
  expect(copy.inner.filter.value()).toBe("");
  expect(find(root, "row-SHOP-41")).toBeDefined();
});

test("N opens New ticket and R refreshes", async () => {
  const copy = await list();
  env.calls.length = 0;
  key(copy.render(), "n");
  expect(env.calls.find((c) => c.fn === "openOverlay")?.args[0]).toMatchObject({
    props: { view: "dialog", form: "create" },
    kind: "dialog",
  });
  env.calls.length = 0;
  key(copy.render(), "r");
  await flush();
  expect(fetched().some((u) => u.includes("/jsonapi/bb_ticket/bb_ticket?"))).toBe(true);
});

test("letters typed into the filter do not act as keys", async () => {
  const copy = await list();
  copy.inner.filter.handlers.focus({}, {});
  env.calls.length = 0;
  key(copy.render(), "n");
  expect(env.calls.find((c) => c.fn === "openOverlay")).toBeUndefined();
});

test("the ... menu lists Refresh alone and it acts", async () => {
  const copy = await list();
  env.calls.length = 0;
  click(find(copy.render(), "list-menu"));
  const spec: any = env.calls.find((c) => c.fn === "openOverlay")?.args[0];
  expect(spec).toMatchObject({
    mod: "bakers",
    kind: "popup",
    width: 220,
    props: { view: "menu" },
  });
  expect(spec.props.items.map((i: any) => i.label)).toEqual(["Refresh"]);
  env.calls.length = 0;
  const [refresh] = spec.props.items;
  await actions.perform(refresh.action);
  await flush();
  expect(fetched().some((u) => u.includes("/jsonapi/bb_ticket/bb_ticket?"))).toBe(true);
});

test("the closed state lists the server's closed tickets", async () => {
  const copy = await list({ state: "closed" });
  const root = copy.render();
  expect(find(root, "row-SHOP-49")).toBeDefined();
  expect(find(root, "row-SHOP-41")).toBeUndefined();
});

test("a closed selected ticket is not in the Open list and shows once when closed", async () => {
  activeSpace();
  env.shared["bakers.selected"] = "SHOP-49";
  backend();
  env.shared["bakers.filter"] = { ...DEFAULT };
  const Bakers = await load("bakers/main.js");
  const copy = mount(Bakers, { view: "ticket.list" });
  await flush();
  const { getStore } = await import("../../../mods/bakers/ticket/store.js");
  expect(getStore().byId("SHOP-49")?.closed).toBe(true); // the store holds the selected ticket
  expect(find(copy.render(), "row-SHOP-49")).toBeUndefined();
  share("bakers.filter", { ...DEFAULT, state: "closed" });
  await flush();
  let rows = 0;
  walk(copy.render(), (n: any) => {
    if (n?.calls?.id?.[0] === "row-SHOP-49") rows++;
  });
  expect(rows).toBe(1);
});

test("the closed list follows the project choice: every project, then the chosen ones", async () => {
  activeSpace();
  backend({
    jsonapi: {
      projects: [
        { id: "p1", name: "acme-shop", key: "ACMESHOP" },
        { id: "p2", name: "other", key: "OTHER" },
      ],
      tickets: [
        ...shop,
        {
          id: "u90",
          identifier: "OTHER-1",
          title: "Old",
          state: "done",
          closed: true,
          project: "p2",
        },
      ],
    },
  });
  env.shared["bakers.filter"] = { ...DEFAULT, state: "closed" };
  const Bakers = await load("bakers/main.js");
  const copy = mount(Bakers, { view: "ticket.list" });
  await flush();
  let root = copy.render();
  expect(find(root, "row-SHOP-49")).toBeDefined();
  expect(find(root, "row-OTHER-1")).toBeDefined();
  share("bakers.projects", ["p2"]); // the Projects popup, another copy, chose
  await flush();
  root = copy.render();
  expect(find(root, "row-SHOP-49")).toBeUndefined();
  expect(find(root, "row-OTHER-1")).toBeDefined();
  expect(fetched().some((u) => u.includes("[operator]=IN") && u.includes("value][]=p2"))).toBe(
    true,
  );
});

test("filters narrow the rows; with nothing left the hint says so", async () => {
  const copy = await list({ state: "plan" });
  let root = copy.render();
  expect(find(root, "row-SHOP-56")).toBeDefined();
  expect(find(root, "row-SHOP-41")).toBeUndefined();
  env.shared["bakers.filter"] = { ...DEFAULT, mine: true }; // the signed-in user has no ticket
  root = copy.render();
  expect(find(root, "row-SHOP-56")).toBeUndefined();
  expect(findText(root, "Nothing matches these filters.")).toBeDefined();
});

test("New ticket button opens the dialog", async () => {
  const copy = await list();
  env.calls.length = 0;
  click(find(copy.render(), "new-ticket"));
  expect(env.calls.find((c) => c.fn === "openOverlay")?.args[0]).toMatchObject({
    props: { view: "dialog", form: "create" },
  });
});

test("empty hint and key hint as drawn", async () => {
  const root = (await list()).render();
  expect(findText(root, "No other active runs on your runners.")).toBeDefined();
  const hint = findText(
    root,
    "Enter or a double click shows the ticket in the panel, N a new ticket, / the filter, R refreshes, cmd-K the actions of the selected ticket. The filter bar narrows the list. Up and down move the selection; the panel, when shown, follows it.",
  );
  expect(hint.calls.text_size).toEqual([11]);
});

test("an empty project shows the hint, no rows and nothing selected", async () => {
  activeSpace();
  backend({ jsonapi: { tickets: [] } });
  const Bakers = await load("bakers/main.js");
  const copy = mount(Bakers, { view: "ticket.list" });
  await flush();
  const root = copy.render();
  expect(findText(root, "No other open tickets.")).toBeDefined();
  expect(texts(root).some((t) => /^SHOP-/.test(t))).toBe(false);
  expect(env.shared["bakers.selected"]).toBe(null);
});

/** Mounts the list with the given filter; the caller sets up the backend first. */
async function mountWith(patch: any) {
  env.shared["bakers.filter"] = { ...DEFAULT, ...patch };
  const Bakers = await load("bakers/main.js");
  const copy = mount(Bakers, { view: "ticket.list" });
  await flush();
  return copy;
}

/** Every JSON:API fetch hangs, as when a mod reload strands the tickets load. */
function hang() {
  backend();
  env.fetch = () => new Promise(() => {});
}

/** One tick of the window, which ends a load past its deadline. */
async function tick() {
  const { get }: any = await import("../../../mods/bakers/core/registry.js");
  get("window.task", "ticket.watch").run();
  await flush();
}

const offline = (root: any) => texts(root).some((t) => t.startsWith("bakers offline"));

test("closed list: a failure shows the message with Retry", async () => {
  activeSpace(); // no backend: the CLI is missing
  const copy = await mountWith({ state: "closed" });
  const root = copy.render();
  expect(offline(root)).toBe(true);
  expect(findText(root, "Nothing matches these filters.")).toBeUndefined();
  backend();
  click(find(root, "retry"));
  await flush();
  expect(find(copy.render(), "row-SHOP-49")).toBeDefined();
});

test("while the tickets load the list says Loading tickets…", async () => {
  activeSpace();
  hang();
  const root = (await mountWith({ myRuns: true })).render();
  expect(findText(root, "Loading tickets…")).toBeDefined();
  expect(findText(root, "Nothing matches these filters.")).toBeUndefined();
  expect(offline(root)).toBe(false);
});

test("AC8 local list: a load that never answers fails after 30 s with Retry", async () => {
  activeSpace();
  hang();
  const copy = await mountWith({});
  expect(offline(copy.render())).toBe(false);
  setSystemTime(new Date(Date.now() + 31_000));
  await tick();
  const root = copy.render();
  expect(offline(root)).toBe(true);
  expect(find(root, "retry")).toBeDefined();
  expect(findText(root, "Loading tickets…")).toBeUndefined();
  expect(findText(root, "Nothing matches these filters.")).toBeUndefined();
});

test("the list redraws when the deadline ends the load, not before", async () => {
  await load("bakers/main.js");
  const { redraws } = await watched("ticket.list", hang);
  const before = redraws();
  await tick();
  expect(redraws()).toBe(before); // still loading: nothing to redraw
  setSystemTime(new Date(Date.now() + 31_000));
  await tick();
  expect(redraws()).toBeGreaterThan(before);
});

test("AC8 a hung closed list: loading, then failure at 30 s, then Retry loads the rows", async () => {
  activeSpace();
  hang();
  const copy = await mountWith({ state: "closed" });
  expect(findText(copy.render(), "Loading tickets…")).toBeDefined();
  fireTimers(30_000);
  await flush();
  const root = copy.render();
  expect(texts(root).some((t) => /did not load within 30 s/.test(t))).toBe(true);
  backend();
  click(find(root, "retry"));
  await flush();
  expect(find(copy.render(), "row-SHOP-49")).toBeDefined();
});

test("offline: the CLI's message inline with Retry", async () => {
  activeSpace();
  const Bakers = await load("bakers/main.js");
  const copy = mount(Bakers, { view: "ticket.list" });
  await flush();
  const root = copy.render();
  expect(texts(root).some((t) => t.startsWith("bakers offline"))).toBe(true);
  backend();
  click(find(root, "retry"));
  await flush();
  expect(find(copy.render(), "row-SHOP-41")).toBeDefined();
});

// HERDRAPP-51 AC8: with projects chosen a failed load is the failure, never "Nothing matches".
test("AC8 a rejected load with two projects chosen shows the failure, not the empty text", async () => {
  activeSpace();
  backend();
  env.fetch = async () => new Response("down", { status: 500 });
  env.shared["bakers.projects"] = ["p1", "p2"];
  const root = (await mountWith({ myRuns: true })).render();
  expect(find(root, "retry")).toBeDefined();
  expect(findText(root, "Nothing matches these filters.")).toBeUndefined();
});

test("AC8 a failed refresh after rows loaded shows the failure once the chosen projects show none", async () => {
  activeSpace();
  backend();
  const copy = await mountWith({});
  expect(find(copy.render(), "row-SHOP-41")).toBeDefined();
  env.fetch = async () => new Response("down", { status: 500 });
  copy.inner.refresh(cx());
  await flush();
  env.shared["bakers.projects"] = ["p-without-open-tickets"];
  const root = copy.render();
  expect(find(root, "retry")).toBeDefined();
  expect(findText(root, "Nothing matches these filters.")).toBeUndefined();
});

// HERDRAPP-51 review F2: the deadline belongs to the newest read, a refresh too.
test("AC8 a refresh that hangs after a good load fails after 30 s, never Nothing matches", async () => {
  activeSpace();
  backend();
  const copy = await mountWith({});
  expect(find(copy.render(), "row-SHOP-41")).toBeDefined();
  hang();
  copy.inner.refresh(cx());
  await flush();
  env.shared["bakers.projects"] = ["p-without-open-tickets"];
  setSystemTime(new Date(Date.now() + 40_000));
  await tick();
  const root = copy.render();
  expect(offline(root)).toBe(true);
  expect(find(root, "retry")).toBeDefined();
  expect(findText(root, "Nothing matches these filters.")).toBeUndefined();
});

// HERDRAPP-51 review F3: a first load that hangs is over once a newer refresh answers.
test("AC8 a refresh answering while the first load hangs leaves no offline error at 31 s", async () => {
  activeSpace();
  hang();
  const copy = await mountWith({});
  backend();
  void store.getStore().refresh(); // as a change does: the button is off while the first load is open
  await flush();
  expect(find(copy.render(), "row-SHOP-41")).toBeDefined();
  setSystemTime(new Date(Date.now() + 31_000));
  await tick();
  const { loadError } = await import("../../../mods/bakers/ticket/store.js");
  expect(loadError()).toBeNull();
});

test("AC8 a user read that hangs is no ticket failure: the rows stay, no offline error", async () => {
  activeSpace();
  backend();
  const serve = env.fetch;
  env.fetch = (url: string, o?: any) =>
    url.includes("/user/user") ? new Promise(() => {}) : (serve?.(url, o) as any);
  const copy = await mountWith({});
  setSystemTime(new Date(Date.now() + 31_000));
  await tick();
  expect(find(copy.render(), "row-SHOP-41")).toBeDefined();
  const { loadError } = await import("../../../mods/bakers/ticket/store.js");
  expect(loadError()).toBeNull();
});

test("a user read that answers late: the shared My runs count follows without another ticket read", async () => {
  activeSpace();
  backend();
  const serve = env.fetch;
  let answer = () => {};
  env.fetch = (url: string, o?: any) =>
    url.includes("/user/user")
      ? new Promise((ok) => (answer = () => ok(serve?.(url, o) as any)))
      : (serve?.(url, o) as any);
  const copy = await mountWith({ myRuns: true });
  const count = () => (env.shared["bakers.myRuns"] as any)?.count;
  expect(count()).toBe(0); // the tickets are there, the user is not
  expect(find(copy.render(), "row-SHOP-41")).toBeUndefined();
  setSystemTime(new Date(Date.now() + 31_000));
  await tick(); // the deadline releases who waits for the user
  expect(count()).toBe(0);
  const reads = () => fetched().filter((u) => u.includes("/bb_ticket/bb_ticket?")).length;
  const before = reads();
  answer();
  await flush();
  expect(count()).toBe(1);
  expect(find(copy.render(), "row-SHOP-41")).toBeDefined();
  expect(reads()).toBe(before);
});

test("AC8 an unreadable chosen project with a failed project list shows the failure", async () => {
  activeSpace();
  backend({ jsonapi: { hide: ["bb_project--bb_project"] } });
  const serve = env.fetch;
  env.fetch = async (url: string, o?: any) =>
    url.includes("/bb_project/bb_project")
      ? (new Response("down", { status: 500 }) as any)
      : serve?.(url, o);
  env.shared["bakers.projects"] = ["p-gone"];
  const root = (await mountWith({})).render();
  expect(find(root, "retry")).toBeDefined();
  expect(findText(root, "Nothing matches these filters.")).toBeUndefined();
});

test("a chosen project without a workspace says why the Label menu is empty, not Loading", async () => {
  activeSpace();
  backend({
    jsonapi: {
      projects: [{ id: "p1", name: "acme-shop", key: "ACMESHOP" }],
      tickets: shop.map((t: any) => ({ ...t, labels: [] })),
    },
  });
  env.shared["bakers.projects"] = ["p1"];
  await mountWith({});
  const { menuCatalog } = await import("../../../mods/bakers/ticket/store.js");
  expect(menuCatalog(["p1"])?.error?.message).toBe("The project's workspace could not be read.");
});

test("AC9 the project choice is shared state: a fresh copy shows the same choice", async () => {
  activeSpace();
  backend();
  env.shared["bakers.projects"] = ["p1"];
  const first = await mountWith({});
  expect(texts(find(first.render(), "filter-projects"))).toEqual(["Projects: acme-shop"]);
  const Bakers = await load("bakers/main.js");
  const again = mount(Bakers, { view: "ticket.list" });
  await flush();
  expect(texts(find(again.render(), "filter-projects"))).toEqual(["Projects: acme-shop"]);
  expect(env.shared["bakers.projects"]).toEqual(["p1"]);
});

// HERDRAPP-51 CI contract: every readable project's tickets arrive, also one without a state.
test("a ticket without a state from another project shows in the list and its filter bar", async () => {
  activeSpace();
  backend({
    jsonapi: {
      projects: [
        { id: "p1", name: "acme-shop", key: "ACMESHOP" },
        { id: "p2", name: "other", key: "OTHER" },
      ],
      tickets: [
        ...shop,
        { id: "u91", identifier: "OTHER-2", title: "No state", state: null, project: "p2" },
      ],
    },
  });
  env.shared["bakers.filter"] = { ...DEFAULT, state: "open" };
  const Bakers = await load("bakers/main.js");
  const copy = mount(Bakers, { view: "ticket.list" });
  await flush();
  const root = copy.render();
  expect(find(root, "row-OTHER-2")).toBeDefined();
  expect(find(root, "row-SHOP-56")).toBeDefined();
  expect(find(root, "filter-state")).toBeDefined();
});

/** Clicks `id` in an overlay that closes on it; Herdr then ends the overlay's reads. */
async function clickAndClose(props: any, id: string) {
  const Bakers = await load("bakers/main.js");
  const overlay = asCopy("overlay", () => mount(Bakers, { overlay: "overlay-o", ...props }));
  await flush();
  const restore = closingCopy();
  env.calls.length = 0;
  await hostCall("overlay", () => {
    click(find(overlay.render(), id));
  });
  await flush();
  retire("overlay");
  restore();
}

// HERDRAPP-51 review N1: what an overlay asks for must not depend on the overlay's own copy.
for (const [name, props, id, url] of [
  [
    "the ... Refresh",
    { view: "menu", items: [{ label: "Refresh", action: ["ticket.refresh"] }] },
    "pick-0",
    /\/bb_ticket\/bb_ticket\?.*closed/,
  ],
  [
    "a Freeze submit",
    { view: "dialog", form: "freeze", ticket: "SHOP-41" },
    "primary",
    /\/bb_ticket\/bb_ticket\/u41\?/,
  ],
] as [string, any, string, RegExp][])
  test(`${name} is read in the window's copy and is never offline 31 s later`, async () => {
    activeSpace();
    backend({ bakers_ticket_update: {} });
    const Bakers = await load("bakers/main.js");
    asCopy("status", () => mount(Bakers, { view: "shell.status" }));
    await mountWith({});
    const readBy: string[] = [];
    const serve = env.fetch;
    env.fetch = (u: string, opts?: any) => {
      if (url.test(decodeURIComponent(u))) readBy.push(liveCopy());
      return serve(u, opts);
    };
    await clickAndClose(props, id);
    expect(readBy.at(-1)).toBe("status");
    setSystemTime(new Date(Date.now() + 31_000));
    await tick();
    const { loadError } = await import("../../../mods/bakers/ticket/store.js");
    expect(loadError()).toBeNull();
  });

// HERDRAPP-51 review N2
test("a chosen project that is gone is dropped once a failed project list answers again", async () => {
  activeSpace();
  backend();
  const serve = env.fetch;
  env.fetch = async (url: string, o?: any) =>
    url.includes("/bb_project/bb_project")
      ? (new Response("down", { status: 500 }) as any)
      : serve(url, o);
  env.shared["bakers.projects"] = ["p-gone"];
  const copy = await mountWith({});
  env.fetch = serve;
  click(find(copy.render(), "retry"));
  await flush();
  expect(env.shared["bakers.projects"]).toEqual([]);
  expect(find(copy.render(), "row-SHOP-41")).toBeDefined();
});

// HERDRAPP-51 review N3
test("with a failed project list the label catalogs carry its error, not Loading", async () => {
  activeSpace();
  backend();
  const serve = env.fetch;
  env.fetch = async (url: string, o?: any) =>
    url.includes("/bb_project/bb_project")
      ? (new Response("down", { status: 500 }) as any)
      : serve(url, o);
  await mountWith({});
  const { getStore, menuCatalog } = await import("../../../mods/bakers/ticket/store.js");
  expect(getStore().catalogOfTicket("SHOP-41")?.error).toBeTruthy();
  expect(menuCatalog([])?.error).toBeTruthy();
  expect(menuCatalog(["p1"])?.error).toBeTruthy();
});

// HERDRAPP-51 review N5
test("a refresh after a hanging user read expired reads the user again", async () => {
  activeSpace();
  backend();
  const serve = env.fetch;
  env.fetch = (url: string, o?: any) =>
    url.includes("/user/user") ? new Promise(() => {}) : serve(url, o);
  const copy = await mountWith({});
  setSystemTime(new Date(Date.now() + 31_000));
  await tick();
  env.fetch = serve;
  copy.inner.refresh(cx());
  await flush();
  const { getStore } = await import("../../../mods/bakers/ticket/store.js");
  expect(getStore().user?.uuid).toBe("u-me");
  expect(getStore().started).toBeNull();
});

// HERDRAPP-51 review R2: a project created while the window runs, in a workspace not read yet.
test("a refresh that brings a ticket of a new project reads the project and its labels", async () => {
  const projects = [
    { id: "p1", name: "acme-shop", key: "ACMESHOP", workspace: { id: "w1", name: "acme" } },
  ];
  const tickets: any[] = [...shop];
  backend({ jsonapi: { projects, tickets, foreign: { labels: ["fresh"] } } });
  const { getStore, menuCatalog, ready } = await import("../../../mods/bakers/ticket/store.js");
  const { projectChoices } = await import("../../../mods/bakers/project/state.js");
  await ready();
  await getStore().catalogRead;
  projects.push({ id: "p2", name: "new", key: "NEW", workspace: { id: "w2", name: "beta" } });
  tickets.push({ ...shop[0], id: "n1", identifier: "NEW-1", project: "p2" });
  await getStore().refresh();
  await getStore().catalogRead;
  expect(projectChoices().map((p: any) => p.uuid)).toContain("p2");
  expect(menuCatalog(["p2"])?.labels).toContain("fresh");
  expect(getStore().catalogOfTicket("NEW-1")?.labels).toContain("fresh");
});

// --- The list waits for a signal, it does not check on a timer ----------------------------------

const signals: any = await import("../../../mods/bakers/core/signal.js");
const store: any = await import("../../../mods/bakers/ticket/store.js");
const tabs: any = await import("../../../mods/bakers/ticket/tabs.js");
const filter: any = await import("../../../mods/bakers/ticket/filter.js");
const { showTicketsOf }: any = await import("../../../mods/bakers/ticket/operations/project.js");

/** Mounts a route and counts how often it asks to be redrawn. */
async function watched(route: string, world: () => void = backend) {
  activeSpace();
  world();
  env.shared["bakers.selected"] = "SHOP-41";
  const View = (await import("../../../mods/bakers/core/router.js")).viewOf(route) as any;
  const { c, redraws } = counted();
  const view = new View({});
  view.init({}, c);
  await flush();
  view.render(c);
  await flush();
  return { view, redraws };
}

for (const route of ["ticket.list", "ticket.context"])
  test(`${route} redraws on every change, without a repeating timer`, async () => {
    const { redraws } = await watched(route);
    expect(env.timers.filter((t) => t.every)).toEqual([]);
    for (const change of [
      () => store.requestTicket("SHOP-41"),
      () => tabs.selectTicket("SHOP-56"),
      () => filter.setFilter({ state: "plan" }),
      () => filter.setProjects(["p1"]),
      () => showTicketsOf("p1"),
      () => void store.refresh(),
    ]) {
      const before = redraws();
      change();
      await store.serveRequested();
      await flush();
      expect(redraws()).toBeGreaterThan(before);
    }
    const rest = [redraws(), signals.version()];
    await flush();
    expect([redraws(), signals.version()]).toEqual(rest);
  });

test("a server list's page left open ends as a failure after 30 s", async () => {
  activeSpace();
  hang();
  const copy = await mountWith({ state: "closed" });
  fireTimers(29_999);
  expect(findText(copy.render(), "Loading tickets…")).toBeDefined();
  fireTimers(30_000);
  await flush();
  const root = copy.render();
  expect(texts(root)).toContain("bakers offline: the tickets did not load within 30 s");
  expect(find(root, "retry")).toBeDefined();
});

test("the deadline of a page that answered does not end the next one", async () => {
  const many = Array.from({ length: 60 }, (_, i) => ({
    ...shop[0],
    id: `c${i}`,
    identifier: `OLD-${i}`,
    state: "done",
    closed: true,
  }));
  activeSpace();
  backend({ jsonapi: { tickets: many } });
  const copy = await mountWith({ state: "closed" });
  const [first] = env.timers;
  env.fetch = () => new Promise(() => {});
  click(findText(copy.render(), "Show 50 more") ?? find(copy.render(), "pager"));
  first.fn(cx());
  await flush();
  expect(copy.inner.server.failure ?? null).toBeNull();
  expect(copy.inner.server.asked).toBeTruthy();
});

test("a list chosen in a menu loads although the menu closes at once", async () => {
  activeSpace();
  backend();
  const Bakers = await load("bakers/main.js");
  asCopy("status", () => mount(Bakers, { view: "shell.status" }));
  const copy = await mountWith({});
  const menu = asCopy("menu", () =>
    mount(Bakers, {
      view: "menu",
      overlay: "overlay-m",
      items: [{ label: "Recently closed", action: ["ticket.filter", { state: "closed" }] }],
    }),
  );
  // what the menu's call starts ends with the menu
  const serve = env.fetch;
  env.fetch = (url: string, opts?: any) =>
    liveCopy() === "menu" ? new Promise(() => {}) : serve(url, opts);
  await hostCall("menu", () => {
    click(find(menu.render(), "pick-0"));
  });
  expect(env.timers.filter((t) => t.owner === "menu" && t.ms === 30_000)).toEqual([]);
  retire("menu");
  await flush();
  expect(find(copy.render(), "row-SHOP-49")).toBeDefined();
});

// --- Refresh ------------------------------------------------------------------------------------

/** The requests that read tickets or their runs, in a fixed order. */
const ticketReads = () =>
  fetched()
    .filter((u) => /\/bb_ticket\/bb_ticket|bb_run\/ticket|bb_comment/.test(u))
    .sort();

/** Holds every request from now on; returns what lets them through. */
function held() {
  const serve = env.fetch;
  let open = () => {};
  const gate = new Promise<void>((ok) => (open = ok));
  env.fetch = async (url: string, o?: any) => {
    await gate;
    return serve(url, o);
  };
  return () => {
    env.fetch = serve;
    open();
  };
}

/** Picks the "..." menu's Refresh, as the menu does. */
async function fromMenu(copy: any) {
  env.calls.length = 0;
  click(find(copy.render(), "list-menu"));
  const spec: any = env.calls.find((c) => c.fn === "openOverlay")?.args[0];
  env.calls.length = 0;
  await actions.perform(spec.props.items[0].action);
}

test("Refresh reads the open tickets and the shown ticket once each; R and ... do the same", async () => {
  activeSpace();
  env.shared["bakers.selected"] = "SHOP-41";
  backend();
  const copy = await mountWith({});
  const entries: [string, () => unknown][] = [
    ["button", () => click(find(copy.render(), "refresh"))],
    ["r", () => key(copy.render(), "r")],
    ["menu", () => fromMenu(copy)],
  ];
  let first: string[] = [];
  for (const [name, start] of entries) {
    const release = held();
    env.calls.length = 0;
    await start();
    await flush();
    const sent = ticketReads();
    first = first.length ? first : sent;
    expect([name, sent]).toEqual([name, first]);
    const open = find(copy.render(), "refresh");
    expect(texts(open)).toEqual(["Refreshing…"]);
    expect(open.calls.on_click).toBeUndefined();
    env.calls.length = 0;
    key(copy.render(), "r");
    await fromMenu(copy);
    await flush();
    expect([name, ticketReads()]).toEqual([name, []]);
    release();
    await flush();
    expect(texts(find(copy.render(), "refresh"))).toEqual(["Refresh"]);
  }
  expect(first.filter((u) => u.includes("/bb_ticket/bb_ticket/u41?")).length).toBe(1);
  expect(new Set(first).size).toBe(first.length);
});

test("a failed refresh keeps the rows and shows why above them, with Retry", async () => {
  activeSpace();
  backend();
  const copy = await mountWith({});
  expect(find(copy.render(), "list-failure")).toBeUndefined();
  const serve = env.fetch;
  env.fetch = async () => new Response("down", { status: 500 }) as any;
  click(find(copy.render(), "refresh"));
  await flush();
  const root = copy.render();
  expect(find(root, "row-SHOP-41")).toBeDefined();
  expect(texts(find(root, "list-failure"))).toContain("HTTP 500: bb_ticket/bb_ticket");
  expect(texts(find(root, "refresh"))).toEqual(["Refresh"]);
  expect(find(root, "refresh").calls.on_click).toBeDefined();
  env.fetch = serve;
  click(find(find(root, "list-failure"), "retry"));
  await flush();
  expect(find(copy.render(), "list-failure")).toBeUndefined();
});

test("no Retry is offered while a refresh is open, as it would do nothing", async () => {
  activeSpace();
  backend();
  const copy = await mountWith({});
  store.getStore().fail("SHOP-56", new Error("no access"));
  await flush();
  const strip = () => find(copy.render(), "list-failure");
  expect(find(strip(), "retry")).toBeDefined();
  const release = held();
  click(find(copy.render(), "refresh"));
  await flush();
  expect(texts(strip())).toEqual(["SHOP-56: no access"]);
  release();
  await flush();
  expect(strip()).toBeUndefined();
});

test("a ticket that could not be read is named above the rows", async () => {
  activeSpace();
  backend();
  const copy = await mountWith({});
  store.getStore().fail("SHOP-56", new Error("no access"));
  await flush();
  expect(texts(find(copy.render(), "list-failure"))).toContain("SHOP-56: no access");
});

test("a refresh that hangs ends after 30 s and the button is on again", async () => {
  activeSpace();
  backend();
  const copy = await mountWith({});
  const serve = env.fetch;
  env.fetch = () => new Promise(() => {});
  click(find(copy.render(), "refresh"));
  await flush();
  expect(find(copy.render(), "refresh").calls.on_click).toBeUndefined();
  setSystemTime(new Date(Date.now() + 30_000));
  await tick();
  const root = copy.render();
  expect(texts(find(root, "refresh"))).toEqual(["Refresh"]);
  expect(offline(find(root, "list-failure"))).toBe(true);
  env.fetch = serve;
  click(find(root, "refresh"));
  await flush();
  expect(find(copy.render(), "list-failure")).toBeUndefined();
});

const closedRead = () =>
  fetched().some((u) => /bb_ticket\/bb_ticket\?.*closed/.test(decodeURIComponent(u)));

for (const [name, start] of [
  ["the button", (copy: any) => click(find(copy.render(), "refresh"))],
  ["the ... entry", fromMenu],
] as const)
  test(`Refresh with ${name} starts Recently closed over`, async () => {
    activeSpace();
    backend();
    const copy = await mountWith({ state: "closed" });
    const before = copy.inner.server;
    env.calls.length = 0;
    await start(copy);
    await flush();
    expect(copy.inner.server).not.toBe(before);
    expect(closedRead()).toBe(true);
    expect(find(copy.render(), "row-SHOP-49")).toBeDefined();
  });

test("a failed closed page is asked for again while a refresh is open", async () => {
  activeSpace();
  backend();
  const serve = env.fetch;
  env.fetch = () => new Promise(() => {});
  const copy = await mountWith({ state: "closed" });
  fireTimers(30_000);
  await flush();
  expect(store.getStore().loading).toBe(true); // the clock has not moved: the refresh stays open
  env.fetch = serve;
  click(find(copy.render(), "retry"));
  await flush();
  expect(find(copy.render(), "row-SHOP-49")).toBeDefined();
});
