// Characterisation: every route of the mod as it draws today, in its telling states, pinned as text
// (golden.ts serialiseAll). The snapshots are never rewritten for a refactor: a difference is a fault.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { bakersLayout } from "../scripts/layout.js";
import { RUNNERS, world } from "./fixtures/runners";
import {
  activeSpace,
  applies,
  backend,
  list,
  live,
  NOW,
  plainText,
  read,
  resetMod,
  settled,
  ticketPanel,
  ticketWindow,
} from "./fixtures/shop";
import * as threads from "./fixtures/threads";
import { serialiseAll } from "./golden";
import { click, cx, env, find, fireTimers, flush, load, mount, reset } from "./harness";

const { findNode }: any = await import("../mods/bakers/core/herdr.js");
const registry: any = await import("../mods/bakers/core/registry.js");
const projects: any = await import("../mods/bakers/project/state.js");
const runners: any = await import("../mods/bakers/runner/store.js");
const tickets: any = await import("../mods/bakers/ticket/store.js");
const { publishNote }: any = await import("../mods/bakers/ticket/fields.js");
const { stateItems }: any = await import("../mods/bakers/ticket/operations/state.js");
const { openTicket }: any = await import("../mods/bakers/ticket/tabs.js");
const herdrMain = await Bun.file(new URL("./fixtures/herdr-main.json", import.meta.url)).json();

const u41 = read.u41;
const labels = list[0].labels;
beforeEach(() => {
  reset();
  resetMod();
  setSystemTime(new Date(NOW));
  activeSpace();
});
afterEach(() => {
  setSystemTime();
  read.u41 = u41;
  list[0].labels = labels;
});

const ago = (min: number) => new Date(NOW - min * 60000).toISOString();
const broken = async () => new Response("nope", { status: 500 });
const open = async (props: any) => mount(await load("bakers/main.js"), props);
/** Pins what the copy draws now. */
const pin = (copy: any) => expect(serialiseAll(copy.render(cx()))).toMatchSnapshot();
/** A press of the mouse on the element with this id. */
const press = (copy: any, id: string) => click(find(copy.render(cx()), id));

const PROJECTS = [
  {
    id: "p1",
    name: "acme-shop",
    key: "SHOP",
    workspace: { id: "w1", name: "Acme" },
    description: "The shop of acme",
    repository: { url: "git@git.example:acme/shop.git", default_branch: null },
  },
  { id: "p2", name: "acme-api", key: "API", workspace: { id: "w1", name: "Acme" } },
];
const run = (id: string, number: number, min: number, extra: any = {}) => ({
  id,
  number,
  state: "running",
  agent: "claude",
  started_at: ago(min),
  closed: false,
  runner: "c2",
  ...extra,
});
const ticket = (id: string, extra: any = {}) => ({
  id: id.toLowerCase(),
  identifier: id,
  title: `Title ${id}`,
  state: "working",
  labels: [],
  closed: false,
  project: "p1",
  ...extra,
});
const at = (address: string, id: string, number: number, extra: any = {}) =>
  live(address, id, {
    labels: { "bakers.ticket": id, "bakers.run": String(number) },
    status: "working",
    ...extra,
  });

// --- project -----------------------------------------------------------------------------------

const EPICS = [
  ticket("S-9", { type: "epic", changed: ago(30) }),
  ticket("S-8", { type: "epic", changed: ago(20) }),
  ticket("S-7", { type: "epic", changed: ago(10) }),
  ticket("S-1", { parent: "s-9", runs: [run("r1", 1, 60)] }),
  ticket("S-2", { parent: "s-9", closed: true, state: "done" }),
  ticket("S-4", { parent: "s-8" }),
];
const MONTH = { created_tickets: 9, closed_tickets: 12, runs_per_ticket: 1.4167, job_rating: 4.25 };
const ENVIRONMENTS = [
  {
    id: "e1",
    name: "live",
    project: "p1",
    tier: "production",
    branch: "main",
    base_url: "https://shop.example",
  },
  { id: "e2", name: "stage", project: "p1" },
  { id: "e3", name: "odd", project: "p1", base_url: "ftp://odd.example" },
];

/** The open project's view, with what the server has. */
async function project(view: string, jsonapi: any = {}, failing?: string) {
  env.layout = bakersLayout(structuredClone(herdrMain));
  world({
    jsonapi: {
      projects: PROJECTS,
      tickets: EPICS,
      environments: ENVIRONMENTS,
      figures: () => MONTH,
      ...jsonapi,
    },
  });
  await Promise.all([tickets.ready(), runners.load(), projects.loadChoices()]);
  await flush();
  const real = env.fetch;
  if (failing)
    env.fetch = (url: string, o?: any) => (url.includes(failing) ? broken() : real(url, o));
  const middle = await open({ view: "project.context" });
  const copy = view === "project.context" ? middle : await open({ view });
  projects.openProject("p1");
  await applies();
  fireTimers(300);
  await flush();
  return copy;
}

test("project.context with figures and epics", async () => {
  env.terminals = [at("t1", "S-1", 1)];
  pin(await project("project.context"));
});
test("project.context without description, figures and epics", async () => {
  const bare = [{ ...PROJECTS[0], description: null }];
  pin(await project("project.context", { projects: bare, tickets: [], figures: () => null }));
});
for (const [what, part] of [
  ["the project", "/bb_project/"],
  ["the epics", "/bb_ticket/"],
  ["the figures", "/bakers/statistics/"],
])
  test(`project.context, ${what} cannot be read`, async () => {
    pin(await project("project.context", {}, part));
  });
test("project.context, nothing can be read", async () => {
  pin(await project("project.context", {}, "://"));
});
test("project.context and project.properties without a project", async () => {
  backend();
  pin(await open({ view: "project.context" }));
  pin(await open({ view: "project.properties" }));
});

test("project.properties with environments", async () => {
  pin(await project("project.properties"));
});
test("project.properties without environments and repository", async () => {
  const bare = [{ ...PROJECTS[0], repository: null }];
  pin(await project("project.properties", { projects: bare, environments: [] }));
});
test("project.properties, nothing can be read", async () => {
  pin(await project("project.properties", {}, "://"));
});

// --- runner ------------------------------------------------------------------------------------

const busy = [ticket("SHOP-41", { runs: [run("r1", 1, 60)] })];
const shopOf = { projects: [{ id: "p1", name: "acme-shop", key: "SHOP" }] };

async function spaces(jsonapi: any = {}, props: any = {}) {
  const w = world({ jsonapi: { ...shopOf, tickets: busy, ...jsonapi } });
  env.machines = [...env.machines, { name: "vps", layout: "ready" }];
  await Promise.all([runners.load(), projects.loadChoices()]);
  const copy = await open({
    view: "runner.spaces",
    of: "project",
    id: "p1",
    overlay: "o1",
    ...props,
  });
  return { w, copy };
}

test("runner.spaces of a project: online, offline, another person's", async () => {
  env.spaces = [{ id: "s7", name: "x", folder: "/work/acme-shop/", active: false, tabs: [] }];
  pin((await spaces()).copy);
});
test("runner.spaces, settings unfolded, one of a runner that is not yours", async () => {
  const { copy } = await spaces();
  for (const id of ["c1", "c3"]) press(copy, `runner-${id}-name`);
  pin(copy);
});
test("runner.spaces, Stop asked: still reading, then the answer", async () => {
  const { copy } = await spaces();
  press(copy, "runner-c2-stop");
  pin(copy);
  await flush();
  pin(copy);
});
test("runner.spaces, a start on its way, then failed", async () => {
  const { w, copy } = await spaces();
  press(copy, "runner-c1-start");
  await flush();
  pin(copy);
  w.runner = async () => ({ code: 1, stdout: "", stderr: "no heartbeat" });
  await runners.serveJobs();
  pin(copy);
});
test("runner.spaces, a folder nobody knows; then the runners cannot be read", async () => {
  const { copy } = await spaces({ runners: [{ ...RUNNERS[1], folder: null }] });
  pin(copy);
  env.fetch = broken;
  await runners.load();
  pin(copy);
});
test("runner.spaces without a row, and of an unknown kind", async () => {
  pin((await spaces({ runners: [] })).copy);
  pin((await spaces({}, { of: "nothing" })).copy);
});
test("runner.spaces of a ticket: no controls, one off", async () => {
  const runs = [
    run("r1", 1, 90, { runner: "c1", folder: "/w/one", state: "done", closed: true }),
    run("r2", 2, 60, { runner: "c2", folder: "/w/two", runtime: "microsandbox" }),
    run("r3", 3, 30, { runner: "c3", folder: "/w/three" }),
  ];
  const { copy } = await spaces(
    { tickets: [ticket("SHOP-1", { runs })] },
    { of: "ticket", id: "SHOP-1" },
  );
  await tickets.ready();
  await tickets.getStore().ensure("SHOP-1");
  pin(copy);
});

// --- shell -------------------------------------------------------------------------------------

/** What the layout has in the middle. */
const front = (child: string) => {
  findNode(env.layout, "center").active = child;
};

test("shell.head, shell.left, shell.side and shell.side-body of a project", async () => {
  await project("project.context");
  for (const props of [
    { view: "shell.head" },
    { view: "shell.left", kind: "project" },
    { view: "shell.side" },
    { view: "shell.side-body" },
  ]) {
    const copy = await open(props);
    await flush();
    pin(copy);
  }
});
test("shell.head, shell.left, shell.side and shell.side-body of a ticket", async () => {
  read.u41 = {
    ...u41,
    links: [...u41.links, { uri: "mailto:a@example.com", title: "Mail" }],
  };
  env.terminals = [live("t7", "SHOP-41", { status: "blocked", report: { kind: "question" } })];
  await ticketWindow("SHOP-41");
  openTicket("SHOP-41");
  await settled();
  for (const props of [
    { view: "shell.head" },
    { view: "shell.left", kind: "ticket" },
    { view: "shell.side" },
    { view: "shell.side-body" },
  ]) {
    const copy = await open(props);
    await flush();
    pin(copy);
  }
});
test("shell.head with its menu open", async () => {
  await ticketWindow("SHOP-41");
  openTicket("SHOP-41");
  await settled();
  const copy = await open({ view: "shell.head" });
  press(copy, "actions");
  env.shared["bakers.overlays"] = ["overlay-1"];
  pin(copy);
});
test("shell.head, shell.left, shell.side and shell.side-body with Herdr's tabs in front", async () => {
  backend();
  front("main");
  for (const view of ["shell.head", "shell.left", "shell.side", "shell.side-body"])
    pin(await open({ view, kind: "ticket" }));
});

const tab = (id: string, name: string, index: number, extra: any = {}) => ({
  id,
  name,
  index,
  named: true,
  active: false,
  status: null,
  panes: 1,
  zoomed: false,
  settled: false,
  ...extra,
});
function tabs() {
  env.spaces = [
    {
      id: "s1",
      name: "acme-shop",
      active: true,
      tabs: [
        tab("t1", "notes", 1, { active: true, zoomed: true }),
        tab("t2", "SHOP-41 working", 2, { status: "working" }),
        tab("t3", "zsh", 3, { status: "blocked", named: false }),
        tab("t4", "done", 4, { status: "done" }),
        tab("t5", "picture", 5),
      ],
    },
  ];
  env.panes = [
    { id: "p3", tab: "t3", program: { name: "zsh", icon: "mods/x/zsh.svg", tint: true } },
    { id: "p5", tab: "t5", program: { name: "pic", icon: "mods/x/pic.png" } },
  ];
}

test("shell.tabs: Herdr's tabs, a decorated one, the open panel's button", async () => {
  tabs();
  front("main");
  registry.define("tabs.decorate", "test", {
    decorate: (c: any) => (c.id === "t4" ? { label: "Decorated", dot: "accent" } : null),
  });
  registry.define("tabs.panel", "test", { order: 5, label: "Framed", bordered: true });
  findNode(env.layout, "panel").hidden = false;
  findNode(env.layout, "panel-body").active = "files";
  const copy = await open({ view: "shell.tabs" });
  pin(copy);
  findNode(env.layout, "panel-body").active = "test";
  pin(copy);
});
test("shell.tabs: objects, one of them a preview, in front and behind", async () => {
  tabs();
  backend();
  openTicket("SHOP-41");
  openTicket("SHOP-56", { as: "preview" });
  await settled();
  const copy = await open({ view: "shell.tabs" });
  pin(copy);
  env.shared["bakers.front"] = null;
  front("main");
  pin(copy);
});
for (const [what, window] of [
  ["Windows", { platform: "windows", buttons: true, maximized: false }],
  ["Windows, maximized", { platform: "windows", buttons: true, maximized: true }],
  ["Linux", { platform: "linux", buttons: true, maximized: false }],
  ["macOS with its lights", { platform: "macos", titlebar: "none", fullscreen: false }],
  ["no window", null],
] as [string, any][])
  test(`shell.tabs: the window of ${what}`, async () => {
    tabs();
    env.layout.traffic_lights = [300, 10];
    env.window = window;
    pin(await open({ view: "shell.tabs" }));
  });
test("shell.tabs without a space", async () => {
  env.spaces = [];
  pin(await open({ view: "shell.tabs" }));
});

// --- thread ------------------------------------------------------------------------------------

const TALK = threads.thread("talk", "running", { created: ago(9000), title: "Conversation" });

test("thread.main: no terminal here; not started", async () => {
  const all = [{ ...TALK }];
  await threads.read(all);
  const copy = await open({ view: "thread.main" });
  await flush();
  pin(copy);
  all[0] = threads.thread("talk", "new", { title: "Conversation" });
  await threads.reread();
  pin(copy);
});
test("thread.main: a conversation can be started, and is being started", async () => {
  await threads.read([], {
    bakers_thread_create: () => new Promise(() => {}),
    jsonapi: { runners: [threads.CORE[1]] },
  });
  const copy = await open({ view: "thread.main" });
  pin(copy);
  press(copy, "thread-main-new");
  await flush();
  pin(copy);
});
test("thread.main: it starts", async () => {
  await threads.read([threads.thread("talk", "new")], { bakers_thread_start: {} });
  const copy = await open({ view: "thread.main" });
  press(copy, "thread-main-start");
  await flush();
  pin(copy);
});
test("thread.main: its start was refused", async () => {
  await threads.read([threads.thread("talk", "new")], { bakers_thread_start: new Error("no") });
  const copy = await open({ view: "thread.main" });
  press(copy, "thread-main-start");
  await flush();
  await flush();
  pin(copy);
});
test("thread.main: Herdr refused its terminal", async () => {
  env.terminals = [threads.terminalOf("talk")];
  await threads.read([TALK]);
  const { refuseLayouts } = await import("./fixtures/shop");
  refuseLayouts();
  await settled();
  pin(await open({ view: "thread.main" }));
});
test("thread.main: no runner; not read yet; a failed read; no project", async () => {
  pin(await open({ view: "thread.main" }));
  await threads.read([], { jsonapi: { runners: [] } });
  pin(await open({ view: "thread.main" }));
  resetMod();
  reset();
  threads.intercept("bb_thread", () => new Promise(() => {}));
  await threads.opened([]);
  pin(await open({ view: "thread.main" }));
  threads.intercept("bb_thread", threads.broken);
  await threads.reread();
  await flush();
  pin(await open({ view: "thread.main" }));
});

test("thread.list: its groups, the pointer and the keyboard on a row, a failed read", async () => {
  env.terminals = [threads.terminalOf("t1", "t7", { status: "working" })];
  await threads.read([
    TALK,
    threads.thread("t1", "running", { title: "Fix the build" }),
    threads.thread("t2", "new"),
    threads.thread("t3", "failed"),
    threads.thread("t4", "ended"),
    threads.thread("t5", "running", { runner: "c3" }),
  ]);
  const copy = await open({ view: "thread.list" });
  await flush();
  fireTimers(300);
  await flush();
  pin(copy);
  find(copy.render(), "related-t1").calls.on_hover[0](true, cx());
  copy.inner.cursor.at = "related-t2";
  pin(copy);
  threads.intercept("bb_thread", threads.broken);
  await threads.reread();
  pin(copy);
});
test("thread.list: none, and no project", async () => {
  pin(await open({ view: "thread.list" }));
  await threads.read([]);
  pin(await open({ view: "thread.list" }));
});

test("thread.bar with and without its terminal and thread", async () => {
  env.terminals = [threads.terminalOf("a")];
  await threads.read([threads.thread("a", "running", { title: "Fix the build" })]);
  pin(await open({ view: "thread.bar", thread: "a", overlay: "overlay-9" }));
  env.terminals = [];
  pin(await open({ view: "thread.bar", thread: "gone", overlay: "overlay-9" }));
});

// --- the sidebar -------------------------------------------------------------------------------

const TREE = [
  ticket("SHOP-1", { title: "Pay by card", state: "plan", type: "bug" }),
  ticket("SHOP-2", { title: "Basket", runs: [run("r1", 1, 60, { runner: "c1" })] }),
  ticket("API-1", { title: "Rate limit", state: "review", project: "p2" }),
  ticket("LOST-1", { title: "Of no project here", project: "p9" }),
];
async function tree(shared: any = {}, jsonapi: any = {}) {
  Object.assign(env.shared, shared);
  backend({ jsonapi: { projects: PROJECTS, tickets: TREE, ...jsonapi } });
  const copy = await open({ view: "ticket.tree" });
  await flush();
  copy.render();
  return copy;
}
const sidebar = (px: number) => {
  findNode(env.layout, "sidebar").size = { px };
};

test("ticket.tree folded, then unfolded with the pointer on a project", async () => {
  const copy = await tree();
  pin(copy);
  press(copy, "fold-p1");
  find(copy.render(), "project-p2").calls.on_hover[0](true, cx());
  pin(copy);
});
test("ticket.tree: the cursor on a ticket, then on a project, whose arrows fold", async () => {
  env.terminals = [live("t7", "SHOP-2", { status: "blocked", report: { kind: "question" } })];
  const copy = await tree({ "bakers.unfolded": ["p1"] });
  press(copy, "row-SHOP-2");
  pin(copy);
  press(copy, "project-p2");
  copy.inner.move(-1);
  pin(copy);
});
test("ticket.tree: the search has the keyboard and finds one, then none", async () => {
  const copy = await tree();
  copy.inner.search.focus();
  copy.inner.search.type("card");
  pin(copy);
  copy.inner.search.type("nothing like it");
  pin(copy);
});
test("ticket.tree with the filter on", async () => {
  pin(await tree({ "bakers.filter": { mine: true, state: "plan", type: "bug" } }));
});
test("ticket.tree: closed tickets with more to come", async () => {
  const closed = Array.from({ length: 51 }, (_, i) =>
    ticket(`SHOP-${100 + i}`, { closed: true, state: "done" }),
  );
  pin(await tree({ "bakers.filter": { state: "closed" } }, { tickets: closed }));
});
test("ticket.tree while it loads, without a ticket, and after a failed read", async () => {
  backend({ jsonapi: { projects: [], tickets: [] } });
  const copy = await open({ view: "ticket.tree" });
  pin(copy);
  await flush();
  pin(copy);
  resetMod();
  env.fetch = broken;
  const failed = await open({ view: "ticket.tree" });
  await flush();
  pin(failed);
});
test("ticket.tree and ticket.active-runs in a narrow sidebar", async () => {
  backend();
  sidebar(56);
  pin(await open({ view: "ticket.tree" }));
  pin(await open({ view: "ticket.active-runs" }));
});

test("ticket.active-runs: one needs you, one has no terminal, one is selected", async () => {
  sidebar(300);
  world({
    jsonapi: {
      tickets: [
        ticket("SHOP-1", { runs: [run("r1", 1, 90)] }),
        ticket("SHOP-2", { runs: [run("r2", 2, 60)] }),
        ticket("SHOP-3", { runs: [run("r3", 3, 30)] }),
      ],
    },
  });
  env.terminals = [
    at("t2", "SHOP-2", 2, { status: "blocked", report: { kind: "permission" } }),
    at("t3", "SHOP-3", 3),
  ];
  await tickets.ready();
  await runners.load();
  const copy = await open({ view: "ticket.active-runs" });
  await flush();
  press(copy, "active-r3");
  pin(copy);
});
test("ticket.active-runs while it loads, without one, and after a failed read", async () => {
  sidebar(300);
  world({ jsonapi: { tickets: [] } });
  const copy = await open({ view: "ticket.active-runs" });
  pin(copy);
  await tickets.ready();
  await runners.load();
  pin(copy);
  resetMod();
  sidebar(300);
  env.fetch = broken;
  await tickets.ready().catch(() => null);
  await runners.load();
  pin(copy);
});

const CATALOG = { labels: ["auto", "idea"], types: ["bug", "chore"] };
async function menu(jsonapi: any = {}) {
  backend({
    jsonapi: { projects: PROJECTS, tickets: TREE, catalog: CATALOG, ...jsonapi },
  });
  await tickets.ready();
  await projects.loadChoices();
  await flush();
  const copy = await open({ view: "ticket.filter", overlay: "overlay-7" });
  await flush();
  return copy;
}
test("ticket.filter: the kinds, then each kind's values", async () => {
  const copy = await menu();
  pin(copy);
  const kinds = copy.inner
    .items()
    .map((i: any) => i.kind)
    .filter(Boolean);
  for (const kind of kinds) {
    copy.inner.step(kind);
    pin(copy);
  }
});
test("ticket.filter: higher than its area, with text typed", async () => {
  const copy = await menu();
  copy.inner.step("label");
  copy.inner.input.type("i");
  copy.inner.overflows = true;
  pin(copy);
});

test("ticket.field-picker: labels, loading and read; the priority; a refused read", async () => {
  backend({ jsonapi: { catalog: CATALOG } });
  const base = ["Question", "checkout"];
  const props = { view: "ticket.field-picker", ticket: "SHOP-41", overlay: "overlay-7" };
  const copy = await open({ ...props, field: "labels", base });
  pin(copy);
  await flush();
  pin(copy);
  const single = await open({ ...props, field: "priority", base: 2 });
  await flush();
  pin(single);
  resetMod();
  env.fetch = broken;
  const failed = await open({ ...props, field: "labels", base: [] });
  await flush();
  pin(failed);
});
test("menu with a footer, a reason and lines between its groups", async () => {
  pin(
    await open({
      view: "menu",
      items: stateItems("SHOP-56", "plan"),
      footer: "All states shown",
      footerApi: true,
    }),
  );
  const items = [
    { label: "One", action: ["x"], keys: "O", hint: "hint" },
    { label: "Two", action: ["x"], reason: "Not now", separator: true },
    { label: "Three", action: ["x"], danger: true, separator: true, api: true },
  ];
  pin(await open({ view: "menu", items, tall: true, width: 240, footer: "Said" }));
});

// --- the open ticket ---------------------------------------------------------------------------

const said = (id: string, type: string, min: number, body = `The ${type}.`) => ({
  id,
  type,
  author: "Claude Code",
  created: ago(min),
  body,
});
const chosen = (id: string) => {
  env.shared["bakers.leftTab"] = { ticket: id };
};
/** SHOP-41 ready to be tested, with a comment of each kind the middle shows. */
function written(...more: any[]) {
  list[0].labels = [...labels, "ready-to-test"];
  read.u41 = {
    ...u41,
    comments: [
      ...u41.comments,
      said("a1", "acceptance", 50, "- It works"),
      said("p1", "plan", 40),
      said("s1", "summary", 30),
      ...more,
    ],
    links: [
      { uri: "https://shop-41.ddev.site/cart", title: "Preview" },
      { uri: "https://two.ddev.site" },
    ],
  };
}

for (const [what, more] of [
  ["a text", [said("ti", "testing_instruction", 1, "Open the cart.")]],
  ["steps", [said("ti", "testing_instruction", 1, "1. Open the cart\n2. Check out")]],
  ["nothing yet", []],
] as [string, any[]][])
  test(`ticket.context: Testing with ${what}`, async () => {
    written(...more);
    chosen("testing");
    pin((await ticketWindow()).panel);
  });
for (const id of ["description", "plan", "summary"])
  test(`ticket.context: ${id}`, async () => {
    written();
    chosen(id);
    const { panel } = await ticketWindow();
    pin(panel);
    for (const c of panel.inner.doc.detail.comments) c.loaded = false;
    pin(panel);
    panel.inner.doc.bodyFailure = { kind: "failed", message: "It broke", retry: true };
    pin(panel);
  });
test("ticket.context without texts; with a failed read; without a ticket", async () => {
  const { panel } = await ticketWindow("SHOP-57");
  pin(panel);
  panel.inner.doc.failure = { kind: "failed", message: "It broke", retry: true };
  pin(panel);
  resetMod();
  env.shared["bakers.selected"] = "SHOP-41";
  env.fetch = broken;
  const failed = await open({ view: "ticket.context" });
  await flush();
  pin(failed);
  env.shared["bakers.selected"] = null;
  pin(await open({ view: "ticket.context" }));
});
test("ticket.context while it loads", async () => {
  backend();
  env.shared["bakers.selected"] = "SHOP-41";
  env.fetch = () => new Promise(() => {});
  const copy = await open({ view: "ticket.context" });
  await flush();
  pin(copy);
});

const SIDE = ["ticket.runs", "ticket.comments", "ticket.properties"];
test("the tabs beside a ticket, filled, unfolded and with a note", async () => {
  env.terminals = [live("t7", "SHOP-41", { status: "blocked", report: { kind: "question" } })];
  env.agents = [{ address: "t7", since: NOW - 35 * 60000 }];
  const w = await ticketWindow();
  const views = await Promise.all(SIDE.map((view) => open({ view })));
  await flush();
  for (const copy of views) pin(copy);
  press(views[0], "run-r1");
  pin(views[0]);
  for (const c of w.panel.inner.doc.detail.comments) c.loaded = false;
  pin(views[1]);
  for (const error of [false, true]) {
    publishNote("SHOP-41", "priority", error ? "Refused" : "Saved", error);
    pin(views[2]);
  }
});
test("the tabs beside a ticket: a run that is not here, several runs", async () => {
  const runs = [
    run("r1", 1, 300, { state: "done", closed: true, ended_at: ago(200), step: "plan" }),
    run("r2", 2, 90, { step: "working" }),
  ];
  const shop = [ticket("SHOP-1", { runs, labels: ["ui"], claim_machine: "studio-mac" })];
  await ticketWindow("SHOP-1", { jsonapi: { tickets: shop } });
  for (const view of SIDE) {
    const copy = await open({ view });
    await flush();
    pin(copy);
  }
});
test("ticket.runs: the error log of a failed run, being read, refused, failed and none", async () => {
  const failed = (id: string, number: number, extra: any = {}) =>
    run(id, number, 100 * number, { state: "failed", closed: true, ended_at: ago(50), ...extra });
  const runs = [
    failed("r1", 1, { error_bytes: 30 }),
    failed("r2", 2, { error_bytes: 30 }),
    failed("r3", 3, { error_bytes: 30 }),
    failed("r4", 4, { error_bytes: 0 }),
  ];
  const logs = {
    r1: () => plainText(200, "Error: the worktree is missing\n\tat start\n"),
    r2: () => plainText(403),
    r3: () => plainText(500),
  };
  await ticketWindow("SHOP-1", { jsonapi: { tickets: [ticket("SHOP-1", { runs })], logs } });
  const copy = await open({ view: "ticket.runs" });
  pin(copy);
  await flush();
  for (const id of ["r2", "r3", "r4"]) press(copy, `run-${id}`);
  await flush();
  pin(copy);
});
test("the tabs beside a ticket: empty, failed, loading, without a ticket", async () => {
  await ticketWindow("SHOP-57");
  for (const view of SIDE) {
    const copy = await open({ view });
    await flush();
    pin(copy);
    copy.inner.doc = { failure: null, take() {} };
    pin(copy);
    copy.inner.doc = { failure: { kind: "failed", message: "It broke", retry: true }, take() {} };
    pin(copy);
    copy.inner.id = null;
    pin(copy);
  }
});
test("ticket.properties with everything set", async () => {
  read.u41 = {
    ...u41,
    assignee: "u-me",
    reviewers: ["u-kim"],
    blocked_by: ["u56"],
    parent: { identifier: "SHOP-1", title: "The shop", type: "epic" },
    time_logged: 3600,
  };
  await ticketWindow("SHOP-41", {
    jsonapi: {
      users: [
        { id: "u-me", display_name: "Pascal Glass" },
        { id: "u-kim", display_name: "Kim Lee" },
      ],
    },
  });
  const copy = await open({ view: "ticket.properties" });
  await flush();
  pin(copy);
});

test("ticket.comment: its text, unread, failed, gone", async () => {
  await ticketPanel();
  const copy = await open({ view: "ticket.comment", ticket: "SHOP-41", comment: "c2" });
  pin(copy);
  const { detail } = copy.inner.doc;
  for (const c of detail.comments) c.loaded = false;
  pin(copy);
  copy.inner.doc.bodyFailure = { kind: "failed", message: "It broke", retry: true };
  pin(copy);
  pin(await open({ view: "ticket.comment", ticket: "SHOP-41", comment: "gone" }));
});

test("ticket.run: the run with shells, one shown; the run alone; nothing", async () => {
  const shell = (address: string, opened: string) => ({
    address,
    state: "live",
    labels: { "bakers.exec": "SHOP-41", "bakers.opened": opened },
    program: { name: "zsh" },
  });
  const column = (terminal: string | null) => {
    env.layout = {
      id: "root",
      children: terminal ? [{ id: "run-terminal", type: "block", content: { terminal } }] : [],
    };
  };
  env.shared["bakers.selected"] = "SHOP-41";
  column("t7");
  env.terminals = [live("t7", "SHOP-41", { cwd: "/w" }), shell("vps/t20", "1000")];
  const copy = await open({ view: "ticket.run" });
  pin(copy);
  env.shared["bakers.runTab"] = { "SHOP-41": "1000" };
  pin(copy);
  env.terminals = [live("t7", "SHOP-41", { labels: { "bakers.ticket": "SHOP-41" } })];
  env.shared["bakers.runTab"] = {};
  pin(copy);
  env.terminals = [];
  pin(copy);
  column(null);
  pin(copy);
});

test("ticket.run-bar of a run, of a shell, without a terminal", async () => {
  await ticketPanel();
  const shell = { address: "t8", state: "live", labels: { "bakers.exec": "SHOP-41" } };
  env.terminals = [live("vps/t7"), shell];
  const props = { view: "ticket.run-bar", ticket: "SHOP-41", overlay: "overlay-9" };
  pin(await open(props));
  pin(await open({ ...props, terminal: "t8" }));
  env.terminals = [];
  pin(await open({ ...props, ticket: "SHOP-0" }));
});

test("ticket.project-runs: runs here and elsewhere, none, failed, without a project", async () => {
  pin(await open({ view: "ticket.project-runs" }));
  const shop = [
    ticket("SHOP-1", { runs: [run("r1", 1, 90, { runner: "c1" })] }),
    ticket("SHOP-2", { runs: [run("r2", 2, 60)], claim_machine: "studio-mac" }),
  ];
  backend({ jsonapi: { tickets: shop, projects: PROJECTS } });
  env.terminals = [live("t7", "SHOP-1", { status: "working" })];
  projects.openProject("p1");
  await applies();
  const copy = await open({ view: "ticket.project-runs" });
  pin(copy);
  await tickets.ready();
  await flush();
  pin(copy);
  env.fetch = broken;
  await tickets.getStore().refresh();
  await flush();
  pin(copy);
});

test("ticket.refresh before a read, after it, offline", async () => {
  backend();
  const copy = await open({ view: "ticket.refresh" });
  pin(copy);
  await tickets.ready();
  pin(copy);
  resetMod();
  env.exec = async () => ({ code: 127, stdout: "", stderr: "bakers: not found" });
  await tickets.ready().catch(() => null);
  pin(copy);
});

// --- the palette -------------------------------------------------------------------------------

async function palette(id: string | null = "SHOP-41", props: any = {}) {
  backend({ jsonapi: { projects: [PROJECTS[0]] } });
  env.keys = [{ section: "global", keys: "cmd-shift-o", action: "bakers.goto" }];
  const copy = await open({ view: "ticket.actions", ticket: id, overlay: "overlay-9", ...props });
  await flush();
  return copy;
}
test("ticket.actions: a ticket's actions, the arrows on the next row", async () => {
  const copy = await palette();
  pin(copy);
  copy.inner.move(1);
  pin(copy);
});
test("ticket.actions without a ticket, with text, and while the ticket loads", async () => {
  const copy = await palette(null);
  pin(copy);
  copy.inner.input.type("shop-4");
  pin(copy);
  backend();
  pin(await open({ view: "ticket.actions", ticket: "SHOP-41", overlay: "overlay-9" }));
});
test("ticket.actions: its ticket cannot be read", async () => {
  pin(await palette("SHOP-0"));
});
for (const page of ["state", "move", "tickets", "ticket"])
  test(`ticket.actions: the page ${page}`, async () => {
    const copy = await palette();
    copy.inner.push({ page, id: "SHOP-41" }, cx());
    pin(copy);
    await flush();
    pin(copy);
  });

test("a route nobody knows", async () => {
  pin(await open({ view: "nobody.knows" }));
});
