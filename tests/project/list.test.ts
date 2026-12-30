// The Projects tab (route project.list): every readable project under its workspace, with counts.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { activeSpace, backend, resetMod } from "../fixtures/shop";
import {
  click,
  counted,
  env,
  find,
  fireTimers,
  flush,
  key,
  load,
  mount,
  reset,
  runs,
  texts,
} from "../harness";

const store: any = await import("../../mods/bakers/ticket/store.js");
const { listItems }: any = await import("../../mods/bakers/project/presenter/list.js");

beforeEach(() => {
  reset();
  resetMod();
  activeSpace();
  env.layout = {
    id: "root",
    children: [{ id: "center", active: "main", children: [{ id: "detail-project" }] }],
  };
});
afterEach(() => setSystemTime());

const acme = { id: "w1", name: "acme" };
const zeta = { id: "w0", name: "zeta" };
const PROJECTS = [
  { id: "p0", name: "infra", key: "INFRA", workspace: zeta },
  { id: "p1", name: "acme-shop", key: "ACMESHOP", workspace: acme },
  { id: "p2", name: "acme-api", key: "API", workspace: acme },
  { id: "p3", name: "loose", key: "LOOSE", workspace: null },
];
const run = (id: string, closed = false) => ({
  id,
  state: closed ? "done" : "running",
  agent: "claude",
  started_at: null,
  closed,
  runner: null,
});
const ticket = (id: string, project: string, runs: any[] = [], closed = false) => ({
  id: id.toLowerCase(),
  identifier: id,
  title: id,
  state: closed ? "done" : "working",
  labels: [],
  closed,
  project,
  runs,
});
const TICKETS = [
  ticket("SHOP-1", "p1", [run("r1"), run("r2"), run("r3", true)]),
  ticket("SHOP-2", "p1"),
  ticket("SHOP-3", "p1", [run("r4")], true),
  ticket("API-1", "p2", [run("r5")]),
];
/** 40 projects in one workspace, by name p-00 to p-39. */
const FORTY = Array.from({ length: 40 }, (_, i) => {
  const n = String(i).padStart(2, "0");
  return { id: `id-${n}`, name: `p-${n}`, key: `P${n}`, workspace: acme };
});

/** Mounts the tab over the backend; `tickets: false` leaves the tickets unread. */
async function list(jsonapi: any = {}, o: { tickets?: boolean } = {}) {
  backend({ jsonapi: { projects: PROJECTS, tickets: TICKETS, ...jsonapi } });
  return open(o);
}
async function open(o: { tickets?: boolean } = {}) {
  if (o.tickets !== false) await store.ready();
  const copy = mount(await load("bakers/main.js"), { view: "project.list" });
  await flush();
  copy.render();
  return copy;
}
const rows = (root: any) => find(root, "project-rows").nodes.filter((n: any) => n?.calls?.id);
const ids = (root: any) => rows(root).map((n: any) => n.calls.id[0]);
const row = (root: any, id: string) => find(root, `project-row-${id}`);
const selected = (root: any) =>
  rows(root)
    .filter((n: any) => n.calls.selected?.[0])
    .map((n: any) => n.calls.id[0].replace("project-row-", ""));
const shown = () =>
  runs().filter(([c, a]: any) => c === "layout.select" && a.child === "detail-project").length;
/** Fails or holds the requests for this entity; the others answer as before. */
function intercept(entity: string, reply: () => Promise<any>) {
  const real = env.fetch;
  env.fetch = (url: string, opts?: any) =>
    url.includes(`/${entity}/`) ? reply() : real(url, opts);
  return () => {
    env.fetch = real;
  };
}
const broken = async () => new Response("nope", { status: 500 });
const never = () => new Promise(() => {});

test("listItems keeps groups with a match on name, key or workspace, whatever the case", () => {
  const p = (uuid: string, name: string, k: string) => ({ uuid, name, key: k });
  const groups = [
    {
      workspace: { uuid: "w1", name: "acme" },
      projects: [p("p2", "api", "API"), p("p1", "shop", "SHP")],
    },
    { workspace: { uuid: "w0", name: "Zeta" }, projects: [p("p0", "infra", "INF")] },
  ];
  const names = (q: string) =>
    listItems(groups, q, () => ["1 open"]).map((i: any) => i.heading ?? i.project.name);
  expect(names("")).toEqual(["acme", "api", "shop", "Zeta", "infra"]);
  expect(names("SHO")).toEqual(["acme", "shop"]);
  expect(names("shp")).toEqual(["acme", "shop"]);
  expect(names(" zet ")).toEqual(["Zeta", "infra"]);
  expect(names("nothing")).toEqual([]);
  expect(listItems(groups, "api", () => ["1 open"])).toEqual([
    { heading: "acme", key: "w1" },
    { project: groups[0].projects[0], workspace: "acme", counts: ["1 open"] },
  ]);
});

test("AC2, AC3: every project under its workspace with key, workspace, open tickets and runs", async () => {
  const root = (await list()).render();
  expect(ids(root)).toEqual([
    "project-ws-w1",
    "project-row-p2",
    "project-row-p1",
    "project-ws-w0",
    "project-row-p0",
    "project-ws-none",
    "project-row-p3",
  ]);
  expect(texts(find(root, "project-ws-w1"))).toEqual(["acme"]);
  expect(texts(row(root, "p1"))).toEqual(["acme-shop", "ACMESHOP", "acme", "2 open", "2 runs"]);
  expect(texts(row(root, "p2"))).toEqual(["acme-api", "API", "acme", "1 open", "1 run"]);
  expect(texts(row(root, "p0"))).toEqual(["infra", "INFRA", "zeta", "0 open", "0 runs"]);
});

test("without a selection the first row is selected, and it is shared; a selection stays", async () => {
  const copy = await list();
  expect(env.shared["bakers.project"]).toBe("p2");
  expect(selected(copy.render())).toEqual(["p2"]);
  resetMod();
  env.shared["bakers.project"] = "p0";
  expect(selected((await list()).render())).toEqual(["p0"]);
  expect(shown()).toBe(0);
});

test("AC4: 40 projects: Down 39 times selects the last one and scrolls to it", async () => {
  const copy = await list({ projects: FORTY });
  expect(selected(copy.render())).toEqual(["id-00"]);
  for (let i = 0; i < 39; i++) {
    key(copy.render(), "down");
    copy.render();
  }
  expect(env.shared["bakers.project"]).toBe("id-39");
  // the rows' own children: the heading is 0, the last row 40
  expect(env.scrolls.at(-1)).toBe(40);
  expect(ids(copy.render())[40]).toBe("project-row-id-39");
  key(copy.render(), "down");
  expect(env.shared["bakers.project"]).toBe("id-39");
});

test("Up onto a group's first row scrolls to its heading", async () => {
  const copy = await list();
  for (const _ of [1, 2, 3]) {
    key(copy.render(), "down");
    copy.render();
  }
  expect(env.shared["bakers.project"]).toBe("p3");
  expect(env.scrolls.at(-1)).toBe(6);
  key(copy.render(), "up");
  copy.render();
  expect(env.shared["bakers.project"]).toBe("p0");
  expect(env.scrolls.at(-1)).toBe(3);
});

test("a redraw without a change of selection or search asks for no scroll", async () => {
  const copy = await list({ projects: FORTY });
  copy.render();
  const before = env.scrolls.length;
  expect(before).toBeGreaterThan(0);
  copy.render();
  fireTimers(300);
  copy.render();
  expect(env.scrolls.length).toBe(before);
});

test("a search keeps the selection and scrolls to it when it shows", async () => {
  const copy = await list({ projects: FORTY });
  env.shared["bakers.project"] = "id-25";
  copy.render();
  copy.inner.filter.type("p-2");
  const root = copy.render();
  expect(ids(root)).toHaveLength(11);
  expect(env.shared["bakers.project"]).toBe("id-25");
  expect(env.scrolls.at(-1)).toBe(6);
  const before = env.scrolls.length;
  copy.inner.filter.type("p-1");
  expect(selected(copy.render())).toEqual([]);
  expect(env.shared["bakers.project"]).toBe("id-25");
  expect(env.scrolls.length).toBe(before);
});

test("Enter, cmd-Enter and a double click open the project in the panel; a click only selects", async () => {
  const copy = await list();
  click(row(copy.render(), "p1"));
  expect(env.shared["bakers.project"]).toBe("p1");
  expect(shown()).toBe(0);
  key(copy.render(), "enter");
  expect(shown()).toBe(1);
  key(copy.render(), "cmd-enter");
  expect(shown()).toBe(2);
  click(row(copy.render(), "p0"), { click_count: 2 });
  expect(env.shared["bakers.project"]).toBe("p0");
  expect(shown()).toBe(3);
});

test("with the selection hidden by the search, Enter opens and Down selects the first row shown", async () => {
  const copy = await list();
  env.shared["bakers.project"] = "p0";
  copy.inner.filter.type("acme");
  key(copy.render(), "down");
  expect(env.shared["bakers.project"]).toBe("p2");
  env.shared["bakers.project"] = "p0";
  key(copy.render(), "enter");
  expect(env.shared["bakers.project"]).toBe("p2");
  expect(shown()).toBe(1);
  copy.inner.filter.type("nothing");
  const root = copy.render();
  expect(texts(find(root, "project-rows"))[0]).toBe('Nothing matches "nothing".');
  key(root, "enter");
  key(root, "down");
  expect(shown()).toBe(1);
  expect(env.shared["bakers.project"]).toBe("p2");
});

test("/ goes to the search field, Esc clears it, R reads projects and tickets again", async () => {
  const projects = [...PROJECTS];
  const copy = await list({ projects });
  key(copy.render(), "/");
  expect(copy.inner.filter.focused).toBe(true);
  copy.inner.filter.handlers.focus({}, { notify() {} });
  copy.inner.filter.type("shop");
  const typed = key(copy.render(), "r"); // a letter of the search
  expect(typed.stopped).toBe(false);
  key(copy.render(), "escape");
  expect(copy.inner.filter.value()).toBe("");
  projects.push({ id: "p9", name: "new", key: "NEW", workspace: acme });
  key(copy.render(), "r");
  await flush();
  expect(row(copy.render(), "p9")).toBeDefined();
  expect(store.refreshRequested()).toBe(true);
});

test("AC2: a tab opened again shows projects added and renamed since, without R", async () => {
  const projects = PROJECTS.map((p) => ({ ...p }));
  const first = await list({ projects });
  expect(ids(first.render())).not.toContain("project-row-p9");
  await first.close({});
  projects.push({ id: "p9", name: "new", key: "NEW", workspace: acme });
  projects[1].name = "acme-store";
  const again = await open();
  expect(texts(row(again.render(), "p9"))[0]).toBe("new");
  expect(texts(row(again.render(), "p1"))[0]).toBe("acme-store");
});

test("a tab opened again shows the known projects until the new listing answers", async () => {
  const first = await list();
  await first.close({});
  intercept("bb_project", never);
  expect(rows((await open()).render())).toHaveLength(7);
});

test("AC2: a tab left open lists the projects again every minute", async () => {
  const projects = [...PROJECTS];
  const copy = await list({ projects });
  projects.push({ id: "p9", name: "new", key: "NEW", workspace: acme });
  fireTimers(60000);
  await flush();
  expect(row(copy.render(), "p9")).toBeDefined();
});

test("AC4: projects added above the selected row scroll it into view again", async () => {
  const projects = [...FORTY];
  const copy = await list({ projects });
  env.shared["bakers.project"] = "id-39";
  copy.render();
  expect(env.scrolls.at(-1)).toBe(40);
  for (let i = 0; i < 20; i++)
    projects.push({ id: `a-${i}`, name: `a-${i}`, key: `A${i}`, workspace: acme });
  key(copy.render(), "r");
  await flush();
  copy.render();
  expect(env.scrolls.at(-1)).toBe(60);
  const before = env.scrolls.length;
  copy.render();
  expect(env.scrolls.length).toBe(before);
});

test("AC11: projects that fail show the server's words and Retry, never No readable projects", async () => {
  backend({ jsonapi: { projects: PROJECTS, tickets: TICKETS } });
  const heal = intercept("bb_project", broken);
  const copy = await open();
  const root = copy.render();
  expect(texts(root)).toContain("HTTP 500: bb_project/bb_project");
  expect(texts(root)).not.toContain("No readable projects");
  expect(texts(root)).not.toContain("Loading projects…");
  heal();
  click(find(root, "retry"));
  await flush();
  expect(rows(copy.render())).toHaveLength(7);
  expect(find(copy.render(), "retry")).toBeUndefined();
  intercept("bb_project", broken);
  key(copy.render(), "r");
  await flush();
  expect(texts(copy.render())).toContain("HTTP 500: bb_project/bb_project");
  expect(rows(copy.render())).toHaveLength(7);
});

test("AC11: a listing that never answers has failed after 30 s", async () => {
  backend({ jsonapi: { projects: PROJECTS, tickets: TICKETS } });
  intercept("bb_project", never);
  const start = Date.now();
  const copy = await open({ tickets: false });
  expect(texts(copy.render())).toContain("Loading projects…");
  setSystemTime(start + 31000);
  fireTimers(300);
  expect(texts(copy.render())).toContain("bakers offline: the projects did not load within 30 s");
});

test("no project at all says so", async () => {
  const root = (await list({ projects: [], tickets: [] })).render();
  expect(texts(root)).toContain("No readable projects");
  key(root, "enter");
  expect(shown()).toBe(0);
});

test("AC11: counts not read yet, failed, and failed after a good read", async () => {
  backend({ jsonapi: { projects: PROJECTS, tickets: TICKETS } });
  const copy = await open({ tickets: false });
  const counts = () => texts(row(copy.render(), "p1")).slice(3);
  expect(counts()).toEqual(["… open", "… runs"]);
  const heal = intercept("bb_ticket", broken);
  await store.refresh();
  expect(counts()).toEqual(["– open", "– runs"]);
  expect(texts(copy.render()).filter((x) => x === "HTTP 500: bb_ticket/bb_ticket")).toHaveLength(1);
  click(find(copy.render(), "retry"));
  await flush();
  expect(store.refreshRequested()).toBe(true);
  heal();
  await store.refresh();
  expect(counts()).toEqual(["2 open", "2 runs"]);
  expect(find(copy.render(), "retry")).toBeUndefined();
  intercept("bb_ticket", broken);
  await store.refresh();
  expect(counts()).toEqual(["2 open", "2 runs"]);
  expect(texts(copy.render())).toContain("HTTP 500: bb_ticket/bb_ticket");
});

test("the counts are drawn anew as soon as a ticket was read, without the poll", async () => {
  const tickets = TICKETS.map((t) => ({ ...t }));
  backend({ jsonapi: { projects: PROJECTS, tickets } });
  await store.ready();
  const { default: Tab }: any = await import("../../mods/bakers/project/view/list.js");
  const { c, redraws } = counted();
  const copy = new Tab();
  copy.init({}, c);
  await flush();
  copy.render(c);
  await flush();
  const before = redraws();
  tickets[1].closed = true;
  tickets[1].state = "done";
  store.requestTicket("SHOP-2");
  await store.serveRequested();
  await flush();
  expect(redraws()).toBeGreaterThan(before);
  expect(texts(row(copy.render(c), "p1")).slice(3)).toEqual(["1 open", "2 runs"]);
});

test("the poll redraws only when what is drawn changed", async () => {
  const copy = await list();
  let notified = 0;
  const poll = () => {
    for (const timer of env.timers.filter((x) => x.every && x.ms === 300))
      timer.fn({ notify: () => notified++, spawn() {} });
  };
  poll();
  notified = 0;
  poll();
  expect(notified).toBe(0);
  env.fetch = broken;
  await store.refresh();
  poll();
  expect(notified).toBe(1);
  await copy.close({});
});
