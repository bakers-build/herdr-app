// project/state: the readable projects the Projects filter offers, grouped by workspace.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { activeSpace, backend, resetMod } from "../fixtures/shop";
import { env, fetched, reset, runs } from "../harness";

const ctx: any = await import("../../mods/bakers/project/state.js");

beforeEach(() => {
  reset();
  resetMod();
  activeSpace();
});

afterEach(() => setSystemTime());

const many = [
  { id: "p0", name: "infra", key: "INFRA", workspace: { id: "w0", name: "zeta" } },
  { id: "p1", name: "acme-shop", key: "ACMESHOP", workspace: { id: "w1", name: "acme" } },
  { id: "p2", name: "acme-api", key: "ACMEAPI", workspace: { id: "w1", name: "acme" } },
  { id: "p3", name: "loose", key: "LOOSE", workspace: null },
];

test("loadChoices lists every readable project once, with its workspace", async () => {
  backend({ jsonapi: { projects: many } });
  await ctx.loadChoices();
  await ctx.loadChoices();
  expect(ctx.projectChoices().map((p: any) => [p.name, p.workspace?.name ?? null])).toEqual([
    ["acme-api", "acme"],
    ["acme-shop", "acme"],
    ["infra", "zeta"],
    ["loose", null],
  ]);
  expect(fetched().filter((u) => u.includes("/bb_project/")).length).toBe(1);
  expect(ctx.projectError()).toBeNull();
});

test("workspaceGroups: workspaces by name, their projects by name, Other last", async () => {
  backend({ jsonapi: { projects: many } });
  await ctx.loadChoices();
  expect(
    ctx.workspaceGroups().map((g: any) => [g.workspace.name, g.projects.map((p: any) => p.name)]),
  ).toEqual([
    ["acme", ["acme-api", "acme-shop"]],
    ["zeta", ["infra"]],
    ["Other", ["loose"]],
  ]);
});

test("workspaceGroups sorts without regard to case, also where localeCompare ignores its options", async () => {
  backend({
    jsonapi: {
      projects: [
        { id: "a", name: "beta", key: "B", workspace: { id: "w1", name: "Keytec" } },
        { id: "b", name: "Alpha", key: "A", workspace: { id: "w2", name: "bakers" } },
        { id: "c", name: "alpha2", key: "C", workspace: { id: "w2", name: "bakers" } },
      ],
    },
  });
  const original = String.prototype.localeCompare;
  String.prototype.localeCompare = function (this: string, other: string) {
    return this < other ? -1 : this > other ? 1 : 0;
  };
  try {
    await ctx.loadChoices();
    expect(
      ctx.workspaceGroups().map((g: any) => [g.workspace.name, g.projects.map((p: any) => p.name)]),
    ).toEqual([
      ["bakers", ["Alpha", "alpha2"]],
      ["Keytec", ["beta"]],
    ]);
  } finally {
    String.prototype.localeCompare = original;
  }
});

test("no choices form no group", () => {
  expect(ctx.workspaceGroups()).toEqual([]);
});

test("a failed listing keeps its error and is read again on the next call", async () => {
  env.fetch = async () => new Response("nope", { status: 500 });
  await expect(ctx.loadChoices()).rejects.toBeDefined();
  expect(ctx.projectError()).not.toBeNull();
  backend({ jsonapi: { projects: many } });
  await ctx.loadChoices();
  expect(ctx.projectChoices()).toHaveLength(4);
  expect(ctx.projectError()).toBeNull();
});

test("a listing still open after the timeout is read anew", async () => {
  let hold = true;
  backend({ jsonapi: { projects: many } });
  const real = env.fetch;
  env.fetch = (url: string, opts?: any) =>
    hold && url.includes("/bb_project/") ? new Promise(() => {}) : real(url, opts);
  const start = Date.now();
  void ctx.loadChoices().catch(() => null);
  setSystemTime(start + ctx.LOAD_TIMEOUT_MS);
  hold = false;
  await ctx.loadChoices();
  expect(ctx.projectChoices()).toHaveLength(4);
});

// HERDRAPP-51 review R2: a project created after the listing.
test("loadProjects lists again for an unknown project, once when it stays unknown", async () => {
  const projects = many.slice(0, 2);
  backend({ jsonapi: { projects } });
  const listings = () => fetched().filter((u) => u.includes("/bb_project/")).length;
  await ctx.loadProjects(["p0", "p1"]);
  expect(listings()).toBe(1);
  projects.push(many[2]);
  await ctx.loadProjects(["p0", "p2"]);
  expect(listings()).toBe(2);
  expect(ctx.workspaceOf("p2")).toBe("w1");
  await ctx.loadProjects(["p2", "gone"]);
  await ctx.loadProjects(["p2", "gone"]);
  expect(listings()).toBe(3);
});

// HERDRAPP-51 review R5
test("an empty project list keeps the chosen projects", async () => {
  env.shared["bakers.projects"] = ["p1"];
  backend({ jsonapi: { projects: [], tickets: [], conductors: [] } });
  await ctx.loadChoices();
  expect(ctx.projectChoices()).toEqual([]);
  expect(ctx.currentProjects()).toEqual(["p1"]);
});

test("a project carries its key and its workspace's slug", async () => {
  backend({
    jsonapi: {
      projects: [
        { ...many[1], workspace: { id: "w1", name: "Acme Inc", slug: "acme" } },
        { ...many[3] },
      ],
    },
  });
  await ctx.loadChoices();
  expect(ctx.projectOf("p1")).toEqual({
    uuid: "p1",
    name: "acme-shop",
    key: "ACMESHOP",
    workspace: { uuid: "w1", name: "Acme Inc", slug: "acme" },
  });
  expect(ctx.projectOf("p3").workspace).toBeNull();
  expect(ctx.projectOf("nope")).toBeNull();
});

test("a hanging listing fails after 30 s and reloads", async () => {
  let hold = true;
  backend({ jsonapi: { projects: many } });
  const real = env.fetch;
  env.fetch = (url: string, opts?: any) => (hold ? new Promise(() => {}) : real(url, opts));
  const start = Date.now();
  void ctx.loadChoices().catch(() => null);
  expect(ctx.listState()).toEqual({ loaded: false, error: null });
  setSystemTime(start + ctx.LOAD_TIMEOUT_MS + 1000);
  const { loaded, error } = ctx.listState();
  expect(loaded).toBe(false);
  expect(error.offline).toBe(true);
  expect(error.message).toBe("bakers offline: the projects did not load within 30 s");
  hold = false;
  await ctx.reloadChoices();
  expect(ctx.projectChoices()).toHaveLength(4);
  expect(ctx.listState()).toEqual({ loaded: true, error: null });
});

test("a failed reload keeps the projects and tells the error", async () => {
  const projects = many.slice(0, 2);
  backend({ jsonapi: { projects } });
  await ctx.loadChoices();
  const good = env.fetch;
  env.fetch = async () => new Response("nope", { status: 500 });
  await expect(ctx.reloadChoices()).rejects.toBeDefined();
  expect(ctx.projectChoices()).toHaveLength(2);
  expect(ctx.listState().loaded).toBe(true);
  expect(ctx.listState().error.message).toBe("HTTP 500: bb_project/bb_project");
  env.fetch = good;
  projects.push(many[2]);
  await ctx.reloadChoices();
  expect(ctx.projectChoices()).toHaveLength(3);
  expect(ctx.listState().error).toBeNull();
});

test("an older listing answering late does not replace a newer one", async () => {
  const projects = many.slice(0, 1);
  backend({ jsonapi: { projects } });
  const real = env.fetch;
  const release: (() => void)[] = [];
  env.fetch = async (url: string, opts?: any) => {
    const answer = await real(url, opts);
    if (release.length) return answer;
    await new Promise<void>((ok) => release.push(ok));
    return answer;
  };
  const old = ctx.loadChoices();
  while (!release.length) await new Promise((r) => setTimeout(r, 0));
  projects.push(many[1]);
  await ctx.reloadChoices();
  expect(ctx.projectChoices()).toHaveLength(2);
  release[0]();
  await old;
  expect(ctx.projectChoices()).toHaveLength(2);
});

const centerWith = (...ids: string[]) => ({
  id: "root",
  children: [{ id: "center", active: "main", children: ids.map((id) => ({ id })) }],
});

test("openProject selects, stamps and shows the project in the middle", () => {
  env.layout = centerWith("main", "detail-ticket", "detail-project");
  expect(ctx.selectedProject()).toBeNull();
  ctx.selectProject("p2");
  expect(ctx.selectedProject()).toBe("p2");
  expect(runs()).toEqual([]);
  const before = Date.now();
  ctx.openProject("p1");
  expect(env.shared["bakers.project"]).toBe("p1");
  expect(env.shared["bakers.projectAt"]).toBeGreaterThanOrEqual(before);
  expect(runs()).toContainEqual(["layout.select", { stack: "center", child: "detail-project" }]);
  expect(runs().map(([c]) => c)).not.toContain("tab.new");
});

test("a layout without the detail: openProject says to run the installer again", () => {
  env.layout = centerWith("main", "detail-ticket");
  ctx.openProject("p1");
  expect(runs()).toEqual([]);
  expect(env.calls.filter((c) => c.fn === "notify").map((c) => c.args[0])).toEqual([
    { title: "Run the bakers installer again to show projects", level: "warning" },
  ]);
  env.calls.length = 0;
  env.layout = null; // not told yet: no reason to ask for the installer
  ctx.openProject("p1");
  expect(env.calls.filter((c) => c.fn === "notify")).toEqual([]);
});

test("the command project opens the project a toast names; it is not in cmd-K", async () => {
  const { get }: any = await import("../../mods/bakers/core/registry.js");
  const command = get("command", "project");
  env.layout = centerWith("main", "detail-ticket", "detail-project");
  command.run("");
  expect(env.shared["bakers.project"]).toBeUndefined();
  expect(runs()).toEqual([]);
  command.run("p1");
  expect(env.shared["bakers.project"]).toBe("p1");
  expect(runs()).toContainEqual(["layout.select", { stack: "center", child: "detail-project" }]);
  expect(runs().map(([c]) => c)).not.toContain("tab.new");
  expect(command.label).toBeUndefined();
});
