// HERDRAPP-51: the Projects filter of the Tickets list: a control in the filter bar and its popup,
// every readable project under its workspace, any number chosen, none = every project.
import { beforeEach, expect, test } from "bun:test";
import { activeSpace, backend, list as tickets, resetMod } from "../fixtures/shop";
import { click, cx, env, find, flush, key, load, mount, reset, texts } from "../harness";

const { share }: any = await import("../../mods/bakers/core/signal.js");

beforeEach(() => {
  reset();
  resetMod();
});

const W1 = { id: "w1", name: "acme" };
const W2 = { id: "w2", name: "beta" };
/** Three projects in two workspaces and one without. */
const PROJECTS = [
  { id: "p1", name: "acme-shop", key: "ACMESHOP", workspace: W1 },
  { id: "p2", name: "acme-api", key: "ACMEAPI", workspace: W1 },
  { id: "p3", name: "ops", key: "OPS", workspace: W2 },
  { id: "p4", name: "loose", key: "LOOSE", workspace: null },
];
/** The shop's tickets plus one of acme-api and one of ops. */
const ALL = [
  ...tickets,
  { id: "u80", identifier: "API-1", title: "Rate limit", state: "plan", project: "p2" },
  { id: "u90", identifier: "OPS-1", title: "Rotate certs", state: "working", project: "p3" },
];

async function copyOf(view: string, jsonapi: any = { projects: PROJECTS, tickets: ALL }) {
  activeSpace();
  backend({ jsonapi });
  const Bakers = await load("bakers/main.js");
  const copy = mount(Bakers, view === "ticket.list" ? { view } : { view, overlay: "overlay-7" });
  await flush();
  return copy;
}

const closed = () => env.calls.some((c) => c.fn === "closeOverlay" && c.args[0] === "overlay-7");
const rows = (root: any) => ["SHOP-41", "API-1", "OPS-1"].filter((id) => find(root, `row-${id}`));

test("AC1: with no project chosen the list shows the tickets of every project", async () => {
  const root = (await copyOf("ticket.list")).render();
  expect(rows(root)).toEqual(["SHOP-41", "API-1", "OPS-1"]);
  expect(texts(find(root, "filter-projects"))[0]).toBe("Projects: all");
  expect(find(root, "project-button")).toBeUndefined();
});

test("AC2: chosen projects show only their tickets; the label names them", async () => {
  env.shared["bakers.projects"] = ["p2"];
  const copy = await copyOf("ticket.list");
  let root = copy.render();
  expect(rows(root)).toEqual(["API-1"]);
  expect(texts(find(root, "filter-projects"))[0]).toBe("Projects: acme-api");
  share("bakers.projects", ["p2", "p3"]);
  await flush();
  root = copy.render();
  expect(rows(root)).toEqual(["API-1", "OPS-1"]);
  expect(texts(find(root, "filter-projects"))[0]).toBe("Projects: acme-api +1");
});

test("the Projects control opens exactly the Projects popup", async () => {
  const root = (await copyOf("ticket.list")).render();
  env.calls.length = 0;
  click(find(root, "filter-projects"));
  expect(env.calls.filter((c) => c.fn === "openOverlay").map((c) => c.args[0])).toEqual([
    { mod: "bakers", props: { view: "project.filter" }, kind: "popup", width: 260 },
  ]);
});

test("AC3: projects stand under their workspace: a muted, smaller heading, not choosable", async () => {
  const root = (await copyOf("project.filter")).render();
  const order = ["all", "ws-w1", "p2", "p1", "ws-w2", "p3", "ws-none", "p4"];
  expect(order.map((k) => Boolean(find(root, `pick-${k}`)))).toEqual(order.map(() => true));
  const heading = find(root, "pick-ws-w1");
  expect(texts(heading)).toEqual(["acme"]);
  expect(heading.calls.text_color).toEqual(["muted"]);
  expect(heading.calls.text_size).toEqual([11]);
  expect(heading.calls.pl).toEqual([6]);
  expect(heading.calls.on_click).toBeUndefined();
  expect(find(root, "pick-p1").calls.pl).toEqual([18]);
  expect(texts(find(root, "pick-ws-none"))).toEqual(["Other"]);
  expect(find(root, "picker").calls.w).toEqual([260]);
});

test("AC2: a click chooses and unchooses a project and keeps the popup open", async () => {
  const copy = await copyOf("project.filter");
  env.calls.length = 0;
  click(find(copy.render(), "pick-p3"));
  click(find(copy.render(), "pick-p1"));
  expect(env.shared["bakers.projects"]).toEqual(["p3", "p1"]);
  expect(texts(find(copy.render(), "pick-p3"))[0]).toBe("✓ ops");
  click(find(copy.render(), "pick-p3"));
  expect(env.shared["bakers.projects"]).toEqual(["p1"]);
  expect(closed()).toBe(false);
});

test("All projects clears the choice and closes the popup", async () => {
  env.shared["bakers.projects"] = ["p1", "p3"];
  const copy = await copyOf("project.filter");
  env.calls.length = 0;
  click(find(copy.render(), "pick-all"));
  expect(env.shared["bakers.projects"]).toEqual([]);
  expect(closed()).toBe(true);
});

test("Up and Down skip the workspace headings; Enter toggles and keeps the popup open", async () => {
  const copy = await copyOf("project.filter");
  copy.inner.handle.focused = false;
  find(copy.render(), "picker").calls.on_size_change[0]({ width: 260, height: 60 }, cx());
  env.calls.length = 0;
  key(copy.render(), "down"); // from All projects to the first project, past the heading
  key(copy.render(), "enter");
  expect(env.shared["bakers.projects"]).toEqual(["p2"]);
  key(copy.render(), "down");
  key(copy.render(), "down"); // past the second heading
  key(copy.render(), "enter");
  expect(env.shared["bakers.projects"]).toEqual(["p2", "p3"]);
  expect(closed()).toBe(false);
  key(copy.render(), "escape");
  expect(closed()).toBe(true);
});

test("each project row hints the count the list shares", async () => {
  env.shared["bakers.projectCounts"] = { p1: 6, p2: 1 };
  const root = (await copyOf("project.filter")).render();
  expect(texts(find(root, "pick-p2"))).toEqual(["acme-api", "1"]);
  expect(texts(find(root, "pick-p3"))).toEqual(["ops", "0"]);
});

test("the list shares each project's count with the other filters active", async () => {
  env.shared["bakers.filter"] = {
    myRuns: false,
    mine: false,
    state: "plan",
    label: null,
    type: null,
  };
  await copyOf("ticket.list");
  expect(env.shared["bakers.projectCounts"]).toMatchObject({ p1: 1, p2: 1, p3: 0 });
});

test("a chosen project that is no longer readable is dropped once the projects are listed", async () => {
  env.shared["bakers.projects"] = ["p3", "gone"];
  const root = (await copyOf("ticket.list")).render();
  expect(env.shared["bakers.projects"]).toEqual(["p3"]);
  expect(rows(root)).toEqual(["OPS-1"]);
});

test("an old shared project or workspace is ignored: the list shows every project", async () => {
  env.shared["bakers.project"] = "p1";
  env.shared["bakers.workspace"] = "w1";
  const root = (await copyOf("ticket.list")).render();
  expect(rows(root)).toEqual(["SHOP-41", "API-1", "OPS-1"]);
});

test("a failed project list shows a row that says so", async () => {
  activeSpace();
  backend({ jsonapi: { projects: PROJECTS, tickets: ALL, hide: ["bb_project--bb_project"] } });
  const real = env.fetch;
  env.fetch = (url: string, opts?: any) =>
    url.includes("/bb_project/")
      ? Promise.resolve(new Response("down", { status: 500 }))
      : real(url, opts);
  const Bakers = await load("bakers/main.js");
  const copy = mount(Bakers, { view: "project.filter", overlay: "overlay-7" });
  await flush();
  const t = texts(copy.render()).join(" ");
  expect(t).toContain("Projects could not be loaded");
});

test("All projects stays offered when the project list fails, so a choice can always be cleared", async () => {
  env.shared["bakers.projects"] = ["gone"];
  activeSpace();
  backend({ jsonapi: { projects: PROJECTS, tickets: ALL } });
  const real = env.fetch;
  env.fetch = (url: string, opts?: any) =>
    url.includes("/bb_project/")
      ? Promise.resolve(new Response("down", { status: 500 }))
      : real(url, opts);
  const Bakers = await load("bakers/main.js");
  const copy = mount(Bakers, { view: "project.filter", overlay: "overlay-7" });
  await flush();
  click(find(copy.render(), "pick-all"));
  expect(env.shared["bakers.projects"]).toEqual([]);
});
