// The actions palette (cmd-K): the target ticket's actions and the bakers commands, filtered by
// typing, run with Enter or a click; Change state as a second step.
import { beforeEach, expect, test } from "bun:test";
import { activeSpace, backend, list, live, resetMod } from "../../fixtures/shop";
import {
  click,
  cx,
  env,
  find,
  fetched,
  fireTimers,
  flush,
  key,
  load,
  mount,
  reset,
  runs,
  texts,
  walk,
} from "../../harness";

const TITLE = list.find((t) => t.id === "u41")?.title as string;
// SHOP-38 is closed: only the server search finds it, as in search.test.ts.
const withClosed = [
  ...list,
  {
    id: "u38",
    identifier: "SHOP-38",
    title: "Delivery slots for the cart",
    state: "done",
    labels: [],
    frozen: false,
    closed: true,
  },
];

beforeEach(() => {
  reset();
  resetMod();
});

async function palette(
  ticket: string | null = "SHOP-41",
  settle = true,
  data: any = {},
  extra: Record<string, unknown> = {},
) {
  activeSpace();
  backend(data);
  env.keys = [
    { section: "global", keys: "cmd-shift-o", action: "bakers.goto" },
    { section: "global", keys: "cmd-shift-b", action: "bakers.tickets" },
    { section: "global", keys: "cmd-shift-r", action: "bakers.refresh" },
  ];
  const Bakers = await load("bakers/main.js");
  const copy = mount(Bakers, { view: "ticket.actions", ticket, overlay: "overlay-9", ...extra });
  if (settle) await flush();
  return copy;
}

/** The ids of the palette's rows, in order. */
function rows(root: any): string[] {
  const out: string[] = [];
  walk(root, (n) => {
    const id = n.calls.id?.[0];
    if (typeof id === "string" && /^(action|cmd|state|ticket|runner)-/.test(id)) out.push(id);
  });
  return out;
}

const row = (root: any, id: string) => find(root, id);
/** Tab as Herdr hands it on: no key listener hears it, only the action bound to it in the palette. */
function tab(copy: any) {
  const bound: any = env.calls
    .filter((c) => c.fn === "bind_keys")
    .flatMap((c) => c.args[0] as any[])
    .find((b) => b.keystroke === "tab");
  const root = find(copy.render(), "actions") as any;
  expect(bound?.context).toBe(`${root.calls.key_context?.[0]} > Input`);
  root.all.on_action.find(([name]: any) => name === bound.action)[1](
    { action: bound.action },
    cx(),
  );
}
const opened = () => env.calls.filter((c) => c.fn === "openOverlay").map((c) => c.args[0] as any);
const closed = () => env.calls.filter((c) => c.fn === "closeOverlay").map((c) => c.args[0]);

test("the ticket's actions in the web's order, then the bakers commands, with their keys", async () => {
  const root = (await palette()).render();
  expect(texts(find(root, "actions-target"))).toEqual(["SHOP-41", TITLE, "working"]);
  expect(rows(root)).toEqual([
    "action-edit",
    "action-cancelTicket",
    "action-freeze",
    "action-restart",
    "action-copy",
    "action-agent",
    "action-state",
    "action-move",
    "action-cancel",
    "action-execute",
    "action-large",
    "action-blockers",
    "action-origin",
    "action-spaces",
    "action-link-0",
    "cmd-goto",
    "cmd-new",
    "cmd-tickets",
    "cmd-filter",
    "cmd-active-filters",
    "cmd-my-runs",
    "cmd-pinned",
    "cmd-refresh",
    "cmd-panel",
    "cmd-menu",
  ]);
  expect(texts(row(root, "action-freeze"))).toContain("Unfreeze...");
  expect(texts(row(root, "action-agent"))).toContain("G");
  expect(texts(row(root, "action-move"))).toEqual(["Move to...", "R"]);
  expect(texts(row(root, "action-edit"))).toEqual(["Edit...", "E"]);
  expect(texts(row(root, "action-cancelTicket"))).toEqual(["Cancel ticket...", "X"]);
  expect(texts(row(root, "action-restart"))).toContain("A frozen ticket has no runs to restart.");
  expect(texts(row(root, "cmd-goto"))).toEqual(["Go to ticket...", "cmd-shift-O"]);
  expect(texts(row(root, "cmd-tickets"))).toEqual(["Projects and tickets", "cmd-shift-B"]);
  expect(texts(row(root, "cmd-refresh"))).toEqual(["Refresh", "cmd-shift-R"]);
  expect(texts(row(root, "cmd-new"))).toEqual(["New ticket"]);
  expect(texts(row(root, "cmd-filter"))).toEqual(["Filter projects and tickets..."]);
});

test("without a ticket only the bakers commands", async () => {
  const root = (await palette(null)).render();
  expect(texts(find(root, "actions-target"))).toEqual(["No ticket in front"]);
  expect(rows(root)).toEqual([
    "cmd-goto",
    "cmd-new",
    "cmd-tickets",
    "cmd-filter",
    "cmd-active-filters",
    "cmd-my-runs",
    "cmd-pinned",
    "cmd-refresh",
    "cmd-panel",
    "cmd-menu",
  ]);
});

test("Show agent without a live run says why, and Enter skips it", async () => {
  const copy = await palette();
  copy.inner.input.type("show agent");
  const root = copy.render();
  expect(texts(row(root, "action-agent"))).toContain("No live run terminal");
  expect(row(root, "action-agent").calls.on_click).toBeUndefined();
  env.calls.length = 0;
  key(root, "enter");
  expect(closed()).toEqual([]);
  expect(opened()).toEqual([]);
});

test("Enter runs the first action that can: Edit... opens the edit dialog", async () => {
  const copy = await palette();
  env.calls.length = 0;
  key(copy.render(), "enter");
  expect(closed()).toEqual(["overlay-9"]);
  expect(opened()[0].props).toEqual({ view: "dialog", form: "edit", ticket: "SHOP-41" });
});

test("Show agent with a live run closes the palette and shows the run", async () => {
  env.terminals = [live("t7")];
  const copy = await palette();
  copy.inner.input.type("show agent");
  env.calls.length = 0;
  key(copy.render(), "enter");
  expect(closed()).toEqual(["overlay-9"]);
  const focus = env.calls.find((c) => c.fn === "setShared" && c.args[0] === "bakers.focus");
  expect(JSON.stringify(focus?.args[1])).toContain("t7");
  expect(env.shared["bakers.sideTab"]).toEqual({ ticket: "run" });
});

test("a run that ends before Enter: nothing runs, and the reason shows", async () => {
  env.terminals = [live("t7")];
  const copy = await palette();
  copy.inner.input.type("show agent");
  const root = copy.render();
  env.terminals = [];
  env.calls.length = 0;
  key(root, "enter");
  expect(closed()).toEqual([]);
  expect(opened()).toEqual([]);
  expect(texts(row(copy.render(), "action-agent"))).toContain("No live run terminal");
});

const ciBox = {
  jsonapi: { runners: [{ id: "k2", label: "ci-box", machine: "build-vps", status: "online" }] },
};

test("Move to opens the runners page; choosing one asks in the move dialog", async () => {
  const copy = await palette("SHOP-41", true, ciBox);
  copy.inner.input.type("move to");
  env.calls.length = 0;
  key(copy.render(), "enter");
  await flush();
  const root = copy.render();
  expect(closed()).toEqual([]);
  expect(texts(find(root, "actions-target")).join(" ")).toContain("Move to");
  expect(texts(row(root, "runner-k2"))).toEqual(["ci-box", "build-vps"]);
  expect(texts(root)).toContain("↵ Move · Esc Back");
  key(root, "enter");
  expect(closed()).toEqual(["overlay-9"]);
  expect(opened()[0].props).toEqual({
    view: "dialog",
    form: "move",
    ticket: "SHOP-41",
    runner: "k2",
    name: "ci-box",
  });
});

test("the runners page of a project without runners says so", async () => {
  const copy = await palette("SHOP-41", true, { jsonapi: { runners: [] } }, { page: "move" });
  expect(texts(copy.render())).toContain("No runner in this project.");
});

test("Move to reads the runners of the ticket's own project", async () => {
  const other = [
    {
      id: "u77",
      identifier: "API-7",
      title: "Rate limit",
      state: "plan",
      labels: [],
      project: "p2",
    },
  ];
  const copy = await palette(
    "API-7",
    true,
    {
      jsonapi: {
        projects: [
          { id: "p1", name: "acme-shop", key: "ACMESHOP", workspace: { id: "w1", name: "acme" } },
          { id: "p2", name: "acme-api", key: "ACMEAPI", workspace: { id: "w1", name: "acme" } },
        ],
        tickets: other,
      },
    },
    { page: "move" },
  );
  copy.render();
  const urls = fetched().filter((u) => u.includes("/bb_conductor/"));
  expect(urls.length).toBe(1);
  expect(urls[0]).toContain("[condition][path]=project_id.id");
  expect(urls[0]).toContain("[condition][value]=p2");
});

test("Esc goes back a page and restores its text; Esc on the first page closes", async () => {
  const copy = await palette();
  copy.inner.input.type("mov");
  key(copy.render(), "enter");
  expect(copy.inner.input.value()).toBe("");
  key(copy.render(), "escape");
  expect(copy.inner.input.value()).toBe("mov");
  expect(rows(copy.render())[0]).toBe("action-move");
  expect(closed()).toEqual([]);
  key(copy.render(), "escape");
  expect(closed()).toEqual(["overlay-9"]);
});

test("Tab on a ticket opens its actions page; Backspace in the empty field goes back", async () => {
  const copy = await palette();
  copy.inner.input.type("shop-56");
  expect(texts(copy.render())).toContain("↵ Open ticket · Tab Actions · Esc Close");
  tab(copy);
  await flush();
  const root = copy.render();
  expect(texts(find(root, "actions-target"))).toContain("SHOP-56");
  expect(rows(root)).toEqual([
    "action-edit",
    "action-cancelTicket",
    "action-freeze",
    "action-restart",
    "action-copy",
    "action-agent",
    "action-state",
    "action-move",
    "action-cancel",
    "action-execute",
    "action-large",
    "action-blockers",
    "action-spaces",
  ]);
  key(root, "backspace");
  expect(copy.inner.input.value()).toBe("shop-56");
});

test("the footer says what Enter does", async () => {
  const copy = await palette();
  expect(texts(copy.render())).toContain("↵ Run · Esc Close");
  copy.inner.input.type("change state");
  expect(texts(copy.render())).toContain("↵ Open · Esc Close");
});

test("Go to ticket in the palette opens the tickets page", async () => {
  const copy = await palette();
  env.calls.length = 0;
  click(row(copy.render(), "cmd-goto"));
  const root = copy.render();
  expect(closed()).toEqual([]);
  expect(texts(find(root, "actions-target")).join(" ")).toContain("Go to ticket");
  expect(rows(root).every((r) => r.startsWith("ticket-"))).toBe(true);
});

test("the tickets page searches the server once after 200 ms of quiet", async () => {
  const copy = await palette("SHOP-41", true, {}, { page: "tickets" });
  env.calls.length = 0;
  copy.inner.input.type("de");
  copy.inner.input.type("deliv");
  expect(fetched()).toEqual([]);
  fireTimers(200);
  await flush();
  const searches = fetched();
  expect(searches.length).toBe(2);
  expect(searches[0]).toContain(
    "[path]=identifier&filter[f0][condition][operator]=STARTS_WITH&filter[f0][condition][value]=DELIV",
  );
  expect(searches[1]).toContain(
    "[path]=title&filter[f0][condition][operator]=CONTAINS&filter[f0][condition][value]=deliv",
  );
  expect(rows(copy.render()).every((r) => r.startsWith("ticket-"))).toBe(true);
});

test("Unfreeze... and Cancel run... open their dialogs", async () => {
  const copy = await palette();
  env.calls.length = 0;
  click(row(copy.render(), "action-freeze"));
  click(row(copy.render(), "action-cancel"));
  expect(opened().map((o) => o.props)).toEqual([
    { view: "dialog", form: "unfreeze", ticket: "SHOP-41" },
    { view: "dialog", form: "cancel", ticket: "SHOP-41" },
  ]);
});

test("Copy identifier copies", async () => {
  const copy = await palette();
  env.calls.length = 0;
  click(row(copy.render(), "action-copy"));
  expect(env.calls.filter((c) => c.fn === "clipboard").map((c) => c.args)).toEqual([["SHOP-41"]]);
});

test("typing matches fuzzily and sorts by the best match", async () => {
  const copy = await palette();
  copy.inner.input.type("chst");
  expect(rows(copy.render()).filter((r) => !r.startsWith("ticket-"))[0]).toBe("action-state");
  copy.inner.input.type("can");
  const actions = rows(copy.render()).filter((r) => r.startsWith("action-"));
  expect(actions.slice(0, 3)).toEqual(["action-cancel", "action-cancelTicket", "action-state"]);
});

test("with text typed, matching tickets follow: the store's at once, the server's after 200 ms", async () => {
  const copy = await palette("SHOP-41", true, { jsonapi: { tickets: withClosed } });
  copy.inner.input.type("deliv");
  let ids = rows(copy.render()).filter((r) => r.startsWith("ticket-"));
  expect(ids).toContain("ticket-SHOP-56");
  expect(ids).not.toContain("ticket-SHOP-38");
  fireTimers(200);
  await flush();
  ids = rows(copy.render()).filter((r) => r.startsWith("ticket-"));
  expect(ids).toContain("ticket-SHOP-38");
  expect(ids.filter((r) => r === "ticket-SHOP-56")).toHaveLength(1);
  expect(texts(row(copy.render(), "ticket-SHOP-56"))).toEqual([
    "SHOP-56",
    "Show delivery date on the product page",
    "plan",
  ]);
});

test("an exact identifier comes first and Enter shows it in the panel, no tab", async () => {
  const copy = await palette();
  copy.inner.input.type("shop-56");
  const root = copy.render();
  expect(rows(root).find((r) => r.startsWith("ticket-"))).toBe("ticket-SHOP-56");
  env.calls.length = 0;
  key(root, "enter");
  expect(closed()).toEqual(["overlay-9"]);
  expect(env.shared["bakers.selected"]).toBe("SHOP-56");
  expect(runs()).toContainEqual(["layout.select", { stack: "center", child: "detail-ticket" }]);
  expect(runs().some(([c]: any) => c === "tab.new")).toBe(false);
});

test("an empty field lists no tickets", async () => {
  const root = (await palette()).render();
  expect(rows(root).some((r) => r.startsWith("ticket-"))).toBe(false);
});

test("Change state lists every state, the current one marked, and opens the state dialog", async () => {
  const copy = await palette();
  copy.inner.input.type("change state");
  key(copy.render(), "enter");
  let root = copy.render();
  expect(rows(root)).toEqual([
    "state-qualification",
    "state-plan",
    "state-working",
    "state-review",
    "state-done",
    "state-cancelled",
  ]);
  expect(texts(row(root, "state-working"))).toEqual(["Working", "current"]);
  expect(row(root, "state-working").calls.on_click).toBeUndefined();
  expect(texts(root)).toContain("All states shown; the server refuses what the workflow forbids.");
  key(root, "down");
  key(copy.render(), "down");
  root = copy.render();
  env.calls.length = 0;
  key(root, "enter");
  expect(closed()).toEqual(["overlay-9"]);
  expect(opened()[0].props).toEqual({
    view: "dialog",
    form: "state",
    ticket: "SHOP-41",
    from: "working",
    to: "review",
  });
});

test("Backspace in the empty field goes back from Change state to the actions", async () => {
  const copy = await palette();
  copy.inner.input.type("change state");
  key(copy.render(), "enter");
  key(copy.render(), "backspace");
  expect(rows(copy.render())[0]).toBe("action-state");
});

test("a bakers command runs as its key does", async () => {
  const copy = await palette();
  env.calls.length = 0;
  click(row(copy.render(), "cmd-tickets"));
  expect(closed()).toEqual(["overlay-9"]);
  expect(env.shared["bakers.keyboard"]).toMatchObject({ by: "tree" });
});

test("Esc closes and does nothing else", async () => {
  const copy = await palette();
  env.calls.length = 0;
  key(copy.render(), "escape");
  expect(env.calls.map((c) => c.fn)).toEqual(["closeOverlay"]);
});

test("while the ticket loads, and when it fails, the bakers commands still work", async () => {
  const loadingRoot = (await palette("SHOP-41", false)).render();
  expect(texts(loadingRoot)).toContain("Loading SHOP-41...");
  reset();
  resetMod();
  activeSpace();
  const Bakers = await load("bakers/main.js");
  const copy = mount(Bakers, {
    view: "ticket.actions",
    ticket: "SHOP-41",
    overlay: "o",
  });
  await flush();
  const root = copy.render();
  expect(row(root, "action-failure")).toBeDefined();
  expect(rows(root)).toEqual([
    "action-failure",
    "cmd-goto",
    "cmd-new",
    "cmd-tickets",
    "cmd-filter",
    "cmd-active-filters",
    "cmd-my-runs",
    "cmd-pinned",
    "cmd-refresh",
    "cmd-panel",
    "cmd-menu",
  ]);
  expect(row(root, "cmd-goto").calls.on_click).toBeDefined();
});

test("each page has its own field and placeholder", async () => {
  const copy = await palette();
  expect(copy.inner.input.placeholder).toBe("Search actions and tickets...");
  click(row(copy.render(), "cmd-goto"));
  expect(copy.inner.input.placeholder).toBe("Search tickets...");
  expect(copy.inner.input.focused).toBe(true);
});

test("the highlight lands on the first action once the ticket has loaded", async () => {
  env.terminals = [live("t7")];
  const copy = await palette("SHOP-41", false);
  copy.render();
  await flush();
  const root = copy.render();
  expect(row(root, "action-edit").calls.bg).toBeDefined();
  expect(texts(root)).toContain("↵ Run · Esc Close");
});

test("a press on the palette does not drag the window", async () => {
  const root = (await palette()).render();
  const c = cx();
  find(root, "actions").calls["on_mouse_down:left"][1]({}, c);
  expect(c.stopped).toBe(true);
});

// A Herdr window does not take the keyboard when it opens, and a focus call before its first frame
// lands on nothing; Esc reaches the palette only when its field has the keyboard.
test("the palette takes the keyboard again once mounted", async () => {
  const copy = await palette("SHOP-41", false);
  copy.inner.input.focused = false;
  await flush();
  expect(copy.inner.input.focused).toBe(true);
  copy.inner.input.focused = false;
  fireTimers();
  expect(copy.inner.input.focused).toBe(true);
});

test("opened on Move to, it takes the keyboard; Esc goes back, then closes, writing nothing", async () => {
  const copy = await palette("SHOP-41", false, {}, { page: "move" });
  copy.inner.input.focused = false;
  await flush();
  fireTimers();
  expect(copy.inner.input.placeholder).toBe("Search runners...");
  expect(copy.inner.input.focused).toBe(true);
  env.calls.length = 0;
  key(copy.render(), "escape");
  expect(copy.inner.input.placeholder).toBe("Search actions and tickets...");
  expect(closed()).toEqual([]);
  key(copy.render(), "escape");
  expect(env.calls.map((c) => c.fn)).toEqual(["closeOverlay"]);
});

test("after Esc closed the palette, a late refocus does nothing", async () => {
  const copy = await palette("SHOP-41", false);
  key(copy.render(), "escape");
  copy.inner.input.focused = false;
  await flush();
  fireTimers();
  expect(copy.inner.input.focused).toBe(false);
});

// HERDRAPP-21: the timers above can all land before the first frame; the first layout cannot.
test("the palette takes the keyboard on its first layout, and a later resize leaves it", async () => {
  const copy = await palette();
  copy.inner.input.focused = false;
  const size = find(copy.render(), "actions").calls.on_size_change[0];
  size({ width: 480, height: 622 }, cx());
  expect(copy.inner.input.focused).toBe(true);
  copy.inner.input.focused = false;
  size({ width: 480, height: 300 }, cx());
  expect(copy.inner.input.focused).toBe(false);
});

test("a press inside the palette gives the keyboard back to its field", async () => {
  const copy = await palette();
  copy.inner.input.focused = false;
  const c = cx();
  find(copy.render(), "actions").calls["on_mouse_down:left"][1]({}, c);
  expect(copy.inner.input.focused).toBe(true);
  expect(c.stopped).toBe(true);
});

test("a press outside the palette closes it, so Esc never reaches the pane behind", async () => {
  const copy = await palette();
  env.calls.length = 0;
  find(copy.render(), "actions").calls.on_mouse_down_out[0]({}, cx());
  expect(closed()).toEqual(["overlay-9"]);
  copy.inner.input.focused = false;
  fireTimers();
  expect(copy.inner.input.focused).toBe(false);
});

test("a press on Herdr's frame just outside the palette leaves it open; a press farther closes it", async () => {
  const copy = await palette();
  env.calls.length = 0;
  const out = find(copy.render(), "actions").calls.on_mouse_down_out[0];
  const bounds = { x: 100, y: 100, width: 480, height: 622 };
  out({ local_position: { x: -3, y: 40 }, bounds }, cx());
  out({ local_position: { x: 200, y: 494 }, bounds }, cx());
  expect(closed()).toEqual([]);
  out({ local_position: { x: -60, y: 40 }, bounds }, cx());
  expect(closed()).toEqual(["overlay-9"]);
});

test("the palette reads nothing for a ticket already read, and an unknown one once", async () => {
  activeSpace();
  backend();
  const { getStore, ready } = await import("../../../mods/bakers/ticket/store.js");
  await ready();
  await getStore().ticket("SHOP-41");
  const Bakers = await load("bakers/main.js");
  const reads = () => fetched().filter((u) => /\/bb_ticket\/bb_ticket/.test(u));
  env.calls.length = 0;
  const copy = mount(Bakers, { view: "ticket.actions", ticket: "SHOP-41", overlay: "o" });
  expect(rows(copy.render())).toContain("action-edit");
  await flush();
  expect(reads()).toEqual([]);
  expect(rows(copy.render())).toContain("action-edit");
  const other = mount(Bakers, { view: "ticket.actions", ticket: "SHOP-56", overlay: "o" });
  await flush();
  expect(rows(other.render())).toContain("action-edit");
  expect(reads().length).toBe(1);
});

test("a palette closed before its read answers does not hold up the ticket's next read", async () => {
  activeSpace();
  backend();
  const { getStore, ready } = await import("../../../mods/bakers/ticket/store.js");
  await ready();
  const serve = env.fetch;
  env.fetch = () => new Promise(() => {});
  const Bakers = await load("bakers/main.js");
  mount(Bakers, { view: "ticket.actions", ticket: "SHOP-56", overlay: "o" });
  await flush();
  env.fetch = serve;
  expect((await getStore().ensure("SHOP-56")).ticket.identifier).toBe("SHOP-56");
});

test("the ticket's links close its actions, as the header may have no room for them", async () => {
  const copy = await palette();
  expect(texts(row(copy.render(), "action-link-0"))).toEqual(["Open MR !91"]);
  click(row(copy.render(), "action-link-0"));
  await flush();
  expect(closed()).toHaveLength(1);
  expect(JSON.stringify(env.calls)).toContain("https://git.example/acme/shop/merge_requests/91");
});

test("Blocked by... of a closed ticket only the search found lists what blocked it", async () => {
  const tickets = withClosed.map((t) => (t.id === "u38" ? { ...t, blocked_by: ["u56"] } : t));
  const copy = await palette("SHOP-41", true, { jsonapi: { tickets } });
  copy.inner.input.type("shop-38");
  fireTimers(200);
  await flush();
  tab(copy);
  await flush();
  env.calls.length = 0;
  click(row(copy.render(), "action-blockers"));
  await flush();
  expect(JSON.stringify(opened())).toContain("SHOP-56");
});

test("Execute of a ticket the palette found opens it on the tab Run with its shell", async () => {
  env.shared["bakers.sideTab"] = { ticket: "properties" };
  env.terminals = [live("t9", "SHOP-56", { cwd: "/w" })];
  const copy = await palette();
  copy.inner.input.type("shop-56");
  tab(copy);
  await flush();
  click(row(copy.render(), "action-execute"));
  await flush();
  expect(env.calls.filter((c) => c.fn === "hc")).toHaveLength(1);
  expect(env.shared["bakers.selected"]).toBe("SHOP-56");
  expect(env.shared["bakers.sideTab"]).toEqual({ ticket: "run" });
});

test("the palette's ground is round as its frame, so nothing shows outside the corners", async () => {
  const root = (await palette()).render();
  expect(find(root, "actions")?.calls.rounded).toEqual([7]);
});

test("Tab on a row that is no ticket leaves the palette as it is", async () => {
  const copy = await palette();
  copy.inner.input.type("change state");
  tab(copy);
  expect(copy.inner.input.value()).toBe("change state");
  expect(closed()).toEqual([]);
});
