// The open project: its overview (route project.context), its Actions menu, and the tab Properties beside it (route project.properties).
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { bakersLayout } from "../../scripts/layout.js";
import { MACHINES, RUNNERS, world } from "../fixtures/runners";
import { sshHome } from "../fixtures/ssh-home";
import { activeSpace, applies, resetMod } from "../fixtures/shop";
import {
  click,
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
  walk,
} from "../harness";

const { head, actions }: any = await import("../../mods/bakers/project/presenter/head.js");
const { perform }: any = await import("../../mods/bakers/core/actions.js");
const { share }: any = await import("../../mods/bakers/core/signal.js");
const state: any = await import("../../mods/bakers/project/state.js");
const tickets: any = await import("../../mods/bakers/ticket/store.js");
const runners: any = await import("../../mods/bakers/runner/store.js");
const adds: any = await import("../../mods/bakers/machine/store.js");
const { findNode }: any = await import("../../mods/bakers/core/herdr.js");
const main = await Bun.file(new URL("../fixtures/herdr-main.json", import.meta.url)).json();

beforeEach(() => {
  reset();
  resetMod();
  activeSpace();
  env.layout = bakersLayout(structuredClone(main));
});
afterEach(() => setSystemTime());

const acme = { id: "w1", name: "Acme Inc", slug: "acme" };
const SHOP = {
  id: "p1",
  name: "acme-shop",
  key: "ACMESHOP",
  workspace: acme,
  description: "The shop of acme",
  repository: { url: "git@git.example:acme/shop.git", default_branch: null },
  env_vars: [{ name: "SECRET_TOKEN", value: "hush" }],
};
const API = { id: "p2", name: "acme-api", key: "API", workspace: acme };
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
];
const ticket = (id: string, state: string, project = "p1") => ({
  id: id.toLowerCase(),
  identifier: id,
  title: `Title ${id}`,
  state,
  labels: [],
  closed: false,
  project,
});
const TICKETS = [
  ticket("SHOP-1", "working"),
  ticket("SHOP-2", "plan"),
  ticket("API-1", "plan", "p2"),
];

/** Serves the world, reads tickets, runners and projects as the window's tasks and the list do. */
async function serve(jsonapi: any = {}) {
  world({
    jsonapi: {
      projects: [SHOP, API],
      environments: ENVIRONMENTS,
      tickets: TICKETS,
      runners: [RUNNERS[0], RUNNERS[1], { ...RUNNERS[2], project: "p2" }],
      ...jsonapi,
    },
  });
  await Promise.all([tickets.ready(), runners.load(), state.loadChoices().catch(() => null)]);
  await flush();
}
/** The middle and the tab Properties, mounted as Herdr does with the layout: also while not shown. */
async function mounted() {
  const Bakers = await load("bakers/main.js");
  const side = mount(Bakers, { view: "project.properties" });
  const middle = mount(Bakers, { view: "project.context" });
  await flush();
  return { inner: middle.inner, middle: () => middle.render(), side: () => side.render() };
}
/** Opens a project and lets Herdr, the poll and the reads follow. Returns no drawn node: a node
 *  answers any property, so await would take it for a promise. */
async function show(id = "p1") {
  state.openProject(id);
  await applies();
  fireTimers(300);
  await flush();
}
async function opened(jsonapi: any = {}) {
  await serve(jsonapi);
  const copy = await mounted();
  await show();
  return copy;
}
/** Answers the requests whose URL holds `part` with `reply`; returns how to stop. */
function intercept(part: string, reply: () => Promise<any>) {
  const real = env.fetch;
  env.fetch = (url: string, opts?: any) => (url.includes(part) ? reply() : real(url, opts));
  return () => {
    env.fetch = real;
  };
}
const broken = async () => new Response("nope", { status: 500 });
const never = () => new Promise(() => {});
const section = (root: any, id: string) => texts(find(root, id));
const environmentReads = () => fetched().filter((u) => u.includes("/bb_environment/")).length;

test("nothing selected says so", async () => {
  await serve();
  expect(texts((await mounted()).middle())).toEqual(["No project selected"]);
});

test("the overview has the description and no input", async () => {
  const root = (await opened()).middle();
  expect(texts(root)).toEqual(["DESCRIPTION", "The shop of acme"]);
  const kinds: string[] = [];
  walk(root, (n) => kinds.push(n.kind));
  expect(kinds.filter((k) => /input|textarea|checkbox/i.test(k))).toEqual([]);
});

test("Properties is the project's third tab, after Threads and Runs", async () => {
  await serve();
  await mounted();
  const { sideTabs }: any = await import("../../mods/bakers/core/side.js");
  expect(sideTabs("project", "p1").map((t: any) => [t.id, t.label("p1"), t.route])).toEqual([
    ["threads", "Threads", "thread.list"],
    ["runs", "Runs", "ticket.project-runs"],
    ["project-properties", "Properties", "project.properties"],
  ]);
});

test("Properties without a project says so; R there reads the project again", async () => {
  await serve();
  const copy = await mounted();
  expect(texts(copy.side())).toEqual(["No project selected"]);
  await show();
  const before = environmentReads();
  key(copy.side(), "r");
  await flush();
  expect(environmentReads()).toBe(before + 1);
});

test("AC14: repository and environments in Properties; no runners, no tickets", async () => {
  const copy = await opened();
  const root = copy.side();
  expect(find(root, "project-description")).toBeUndefined();
  expect(section(root, "project-repository")).toEqual([
    "REPOSITORY",
    "git@git.example:acme/shop.git",
    "Default branch: main",
  ]);
  expect(section(root, "project-environments")).toEqual([
    "ENVIRONMENTS",
    "live",
    "production",
    "main",
    "https://shop.example",
    "stage",
  ]);
  expect(find(root, "related-project-runners")).toBeUndefined();
  expect(texts(root).join()).not.toMatch(/runner|cw-macbook/i);
  expect(find(root, "related-project-tickets")).toBeUndefined();
  expect(texts(root)).not.toContain("Show tickets");
  expect(JSON.stringify(texts(root))).not.toContain("hush");
});

test("an environment with an address opens it, one without does nothing", async () => {
  const root = (await opened()).side();
  env.calls.length = 0;
  click(find(root, "environment-e1"));
  expect(env.calls).toEqual([{ fn: "exec", args: ["open", ["https://shop.example"]] }]);
  expect(find(root, "environment-e2").calls.on_click).toBeUndefined();
});

test("an environment's address that cannot be opened is shown as text only", async () => {
  const bare = { id: "e3", name: "local", project: "p1", base_url: "shop.example" };
  const root = (await opened({ environments: [...ENVIRONMENTS, bare] })).side();
  const local = find(root, "environment-e3");
  expect(texts(local)).toEqual(["local", "shop.example"]);
  expect(local.calls.on_click).toBeUndefined();
  expect(local.calls.cursor_pointer).toBeUndefined();
});

test("AC6: nothing held reads None", async () => {
  const bare = { ...SHOP, description: "", repository: null };
  const copy = await opened({ projects: [bare], environments: [], tickets: [], runners: [] });
  const root = copy.side();
  expect(section(copy.middle(), "project-description")).toEqual(["DESCRIPTION", "None"]);
  expect(section(root, "project-repository")).toEqual(["REPOSITORY", "None"]);
  expect(section(root, "project-environments")).toEqual(["ENVIRONMENTS", "None that you can see"]);
});

test("AC6: a field the server leaves out reads Not readable for you", async () => {
  const hidden = { ...SHOP, leaveOut: ["description", "repository"] };
  const copy = await opened({ projects: [hidden] });
  expect(section(copy.middle(), "project-description")).toEqual([
    "DESCRIPTION",
    "Not readable for you",
  ]);
  expect(section(copy.side(), "project-repository")).toEqual([
    "REPOSITORY",
    "Not readable for you",
  ]);
});

test("AC10: Open on the web opens the project's page", async () => {
  await opened();
  const web = actions("p1").find((i: any) => i.label === "Open on the web");
  expect(web.reason).toBeNull();
  env.calls.length = 0;
  await perform(web.action);
  expect(env.calls).toEqual([
    { fn: "exec", args: ["open", ["https://bakers.test/acme/project/acmeshop"]] },
  ]);
});

test("AC10: without a known address Open on the web is off and says why", async () => {
  await opened({ projects: [{ ...SHOP, workspace: null }] });
  const web = actions("p1").find((i: any) => i.label === "Open on the web");
  expect(web.reason).toBe("The address of its web page is not known");
});

test("AC11: the project's read fails alone, with Retry", async () => {
  await serve();
  const heal = intercept("/bb_project/bb_project/p1", broken);
  const copy = await mounted();
  await show();
  const root = copy.middle();
  expect(head("p1").title).toBe("acme-shop"); // the list names it meanwhile
  expect(section(root, "project-failure")).toEqual(["HTTP 500: bb_project/bb_project/p1", "Retry"]);
  expect(texts(root)).not.toContain("None");
  const side = copy.side();
  expect(section(side, "project-failure")).toEqual(["HTTP 500: bb_project/bb_project/p1", "Retry"]);
  expect(section(side, "project-environments")).toContain("live");
  heal();
  click(find(find(side, "project-failure"), "retry"));
  await flush();
  expect(section(copy.middle(), "project-description")).toContain("The shop of acme");
  expect(find(copy.middle(), "project-failure")).toBeUndefined();
  expect(find(copy.side(), "project-failure")).toBeUndefined();
});

test("AC11: the environments' read fails alone, keeping what was read before", async () => {
  await serve();
  const heal = intercept("/bb_environment/", broken);
  const copy = await mounted();
  await show();
  let root = copy.side();
  expect(section(root, "project-environments")).toEqual([
    "ENVIRONMENTS",
    "HTTP 500: bb_environment/bb_environment",
    "Retry",
  ]);
  expect(section(copy.middle(), "project-description")).toContain("The shop of acme");
  heal();
  click(find(find(root, "project-environments"), "retry"));
  await flush();
  expect(section(copy.side(), "project-environments")).toContain("live");
  intercept("/bb_environment/", broken);
  key(copy.middle(), "r");
  await flush();
  root = copy.side();
  expect(section(root, "project-environments").slice(0, 4)).toEqual([
    "ENVIRONMENTS",
    "HTTP 500: bb_environment/bb_environment",
    "Retry",
    "live",
  ]);
});

test("AC11: a read without an answer has failed after 30 s", async () => {
  await serve();
  intercept("/bb_project/bb_project/p1", never);
  const start = Date.now();
  const copy = await mounted();
  await show();
  const root = copy.middle();
  expect(section(root, "project-description")).toEqual(["DESCRIPTION", "Loading…"]);
  setSystemTime(start + 32000);
  fireTimers(300);
  expect(section(copy.middle(), "project-failure")).toEqual([
    "bakers offline: the project did not load within 30 s",
    "Retry",
  ]);
});

test("reads only while the panel shows it", async () => {
  await serve();
  const copy = await mounted();
  env.shared["bakers.project"] = "p1";
  fireTimers(300);
  await flush();
  expect(environmentReads()).toBe(0); // hidden panel
  findNode(env.layout, "center").active = "detail-ticket";
  fireTimers(300);
  await flush();
  expect(environmentReads()).toBe(0); // on another child
  findNode(env.layout, "center").active = "detail-project";
  fireTimers(300);
  await flush();
  fireTimers(300);
  await flush();
  expect(environmentReads()).toBe(1);
  setSystemTime(Date.now() + 5000);
  env.calls.length = 0;
  state.openProject("p1");
  fireTimers(300);
  await flush();
  expect(environmentReads()).toBe(1); // opened again: read once more
  expect(section(copy.middle(), "project-description")).toContain("The shop of acme");
});

test("AC5: the panel follows the list's selection; a project moved on from does not come back", async () => {
  await serve();
  let release = () => {};
  let hold = true;
  const real = env.fetch;
  env.fetch = async (url: string, opts?: any) => {
    const answer = await real(url, opts);
    if (hold && url.includes("/bb_project/bb_project/p1")) {
      hold = false;
      await new Promise<void>((ok) => {
        release = ok;
      });
    }
    return answer;
  };
  const copy = await mounted();
  await show();
  state.selectProject("p2");
  fireTimers(300);
  await flush();
  expect(head(state.selectedProject()).title).toBe("acme-api");
  release();
  await flush();
  expect(head(state.selectedProject()).title).toBe("acme-api");
  expect(texts(copy.middle())).not.toContain("The shop of acme");
});

test("the poll redraws when another module's rows change", async () => {
  const copy = await opened();
  const { define }: any = await import("../../mods/bakers/core/registry.js");
  const rows: any[] = [];
  define("manage.related", "gadgets", { of: "projects", label: "Gadgets", rows: () => rows });
  let notified = 0;
  const poll = () => {
    for (const timer of env.timers.filter((x) => x.every && x.ms === 300))
      timer.fn({ notify: () => notified++, spawn() {} });
  };
  poll();
  notified = 0;
  poll();
  expect(notified).toBe(0);
  rows.push({ id: "g1", label: "Gadget one", note: "on" });
  poll();
  expect(notified).toBe(1);
  expect(section(copy.side(), "related-gadgets")).toContain("Gadget one");
});

test("a machine of its runners that Herdr does not have shows once, with its button", async () => {
  const FW = "0b7c1f0e-1111-4222-8333-444455556666";
  const on = { machineId: FW, project: "p1" };
  const copy = await opened({
    runners: [
      { ...RUNNERS[0], ...on },
      { ...RUNNERS[1], ...on },
      { ...RUNNERS[2], project: "p2" },
    ],
    machines: [{ ...MACHINES[0], id: FW, address: "ssh://cw@fw" }, MACHINES[2]],
  });
  const row = () => section(copy.side(), "related-project-machines");
  expect(find(copy.side(), "related-project-machines")).toBeUndefined(); // worker is it
  env.machines = [{ name: null, layout: "ready" }];
  const h = sshHome();
  h.put(h.config, "Include bakers-machines\n");
  await adds.follow();
  const shown = ["Machines not in Herdr", "cw-framework", "Not in Herdr"];
  expect(row()).toEqual([...shown, "Add cw-framework to Herdr"]);
  expect(find(copy.side(), `related-${FW}`).calls.on_click).toBeUndefined(); // opens nothing
  env.hc = () => ({ code: 1, stdout: "", stderr: '{"error":{"message":"cannot reach it"}}' });
  click(find(copy.side(), `related-${FW}-add`));
  await flush();
  expect(row()).toEqual([...shown, "Connecting…"]);
  await adds.serveAdds();
  expect(row()).toEqual([...shown, "cannot reach it", "Add cw-framework to Herdr"]);
  h.remove();
});

// What modules let one do with a project (project.action) stands in the header's Actions menu.
const NO_RUNNER = "You have no runner in this project whose executor is herdr-core";
test("the menu holds what modules add, with the reason where it cannot run", async () => {
  await opened({ runners: [] });
  const { define }: any = await import("../../mods/bakers/core/registry.js");
  define("project.action", "zap", {
    order: 9,
    label: "Zap",
    of: () => ({ action: ["zap"], reason: "No" }),
  });
  expect(actions("p1").map((i: any) => [i.label, i.reason])).toEqual([
    ["New ticket", null],
    ["New thread", NO_RUNNER],
    ["Open on the web", null],
    ["Zap", "No"],
  ]);
});

test("Spaces... of the project in front stands in cmd-K, also without a runner", async () => {
  await opened({ runners: [] });
  const { all }: any = await import("../../mods/bakers/core/registry.js");
  const rows = all("palette.rows").flatMap((r: any) => r.rows?.() ?? r.of?.() ?? []);
  expect(rows.find((r: any) => r.label === "Spaces...")?.action).toEqual([
    "spaces.open",
    "project",
    "p1",
  ]);
});

test("R in Properties also reads the runners again, whose machines stand there", async () => {
  const copy = await opened();
  const reads = () => fetched().filter((u) => u.includes("/bb_conductor/")).length;
  const before = reads();
  key(copy.side(), "r");
  await flush();
  await runners.serveRequested();
  expect(reads()).toBeGreaterThan(before);
});

test("the project's tabs take the keyboard when it is asked to, once, and only in front", async () => {
  await opened();
  const copy = mount(await load("bakers/main.js"), { view: "shell.left", kind: "project" });
  let taken = 0;
  copy.inner.handle.focus = () => taken++;
  const ask = (by: string, at: number) => share("bakers.keyboard", { by, at });
  ask("tree", Date.now());
  await flush();
  expect(taken).toBe(0);
  ask("detail", Date.now() + 1);
  await flush();
  await flush();
  expect(taken).toBe(1);
  env.shared["bakers.front"] = null;
  findNode(env.layout, "center").active = "detail-ticket";
  ask("detail", Date.now() + 2);
  await flush();
  expect(taken).toBe(1);
});
