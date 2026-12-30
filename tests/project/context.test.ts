// The open project: its header and description in the middle (route project.context), above its main
// thread, and the tab Properties beside it (route project.properties).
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
  runs,
  texts,
  walk,
} from "../harness";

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

test("the middle has the header and the description, nothing else", async () => {
  const root = (await opened()).middle();
  expect(texts(root)).toEqual([
    "acme-shop",
    "ACMESHOP",
    "Acme Inc",
    "Open on the web",
    "Open as space",
    "DESCRIPTION",
    "The shop of acme",
  ]);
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

test("AC6: repository, environments, runners with state in Properties; no tickets", async () => {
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
  expect(section(root, "related-project-runners")).toEqual([
    "Runners",
    "cw-framework · acme-shop",
    "offline",
    "Start runner",
    "cw-macbook · acme-shop",
    "online",
    "Stop runner",
  ]);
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
  expect(section(root, "related-project-runners")).toEqual(["Runners", "None"]);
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

test("AC8: a click on a runner's name opens no overlay and unfolds its settings", async () => {
  const copy = await opened();
  env.calls.length = 0;
  click(find(copy.side(), "runner-c2-name"));
  await flush(1);
  expect(env.calls.some((c) => c.fn === "openOverlay")).toBe(false);
  expect(find(copy.side(), "field-c2-autostart")).toBeDefined();
  expect(find(copy.side(), "field-c1-autostart")).toBeUndefined();
});

test("a failed refresh stands above the runners and keeps an unfolded one usable", async () => {
  const copy = await opened();
  click(find(copy.side(), "runner-c1-name"));
  intercept("/bb_conductor/", broken);
  await runners.load();
  const root = copy.side();
  expect(section(root, "related-project-runners").slice(0, 3)).toEqual([
    "Runners",
    "HTTP 500: bb_conductor/bb_conductor",
    "Retry",
  ]);
  expect(find(root, "field-c1-autostart-on").calls.on_click).toBeDefined();
  expect(find(root, "runner-c1-start").calls.on_click).toBeDefined();
});

test("a stop question ends when another project is selected, also one without runners", async () => {
  const copy = await opened({ runners: [RUNNERS[0], RUNNERS[1]] });
  click(find(copy.side(), "runner-c2-stop"));
  await flush();
  expect(find(copy.side(), "runner-c2-ask")).toBeDefined();
  await show("p2");
  expect(section(copy.side(), "related-project-runners")).toEqual(["Runners", "None"]);
  await show("p1");
  expect(find(copy.side(), "runner-c2")).toBeDefined();
  expect(find(copy.side(), "runner-c2-ask")).toBeUndefined();
  expect(runners.getRunners().job("c2")).toBeNull();
});

test("AC10: Open on the web opens the project's page; the panel holds no input", async () => {
  const root = (await opened()).middle();
  env.calls.length = 0;
  click(find(root, "project-web"));
  expect(env.calls).toEqual([
    { fn: "exec", args: ["open", ["https://bakers.test/acme/project/acmeshop"]] },
  ]);
  const kinds: string[] = [];
  walk(root, (n) => kinds.push(n.kind));
  expect(kinds.filter((k) => /input|textarea|checkbox/i.test(k))).toEqual([]);
});

test("AC10: without a known address Open on the web is off and says why", async () => {
  const root = (await opened({ projects: [{ ...SHOP, workspace: null }] })).middle();
  const button = find(root, "project-web");
  expect(button.calls.disabled).toEqual([true]);
  expect(button.calls.on_click).toBeUndefined();
  expect(button.calls.tooltip).toEqual(["The address of its web page is not known"]);
});

test("AC11: the project's read fails alone, with Retry", async () => {
  await serve();
  const heal = intercept("/bb_project/bb_project/p1", broken);
  const copy = await mounted();
  await show();
  const root = copy.middle();
  expect(texts(find(root, "project-header")).slice(0, 2)).toEqual(["acme-shop", "ACMESHOP"]);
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
  expect(texts(copy.middle())).toContain("acme-api");
  release();
  await flush();
  expect(texts(copy.middle())).toContain("acme-api");
  expect(texts(copy.middle())).not.toContain("The shop of acme");
});

test("the poll redraws when another module's rows change", async () => {
  const copy = await opened();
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
  await runners.load();
  poll();
  expect(notified).toBe(1);
  expect(section(copy.side(), "related-project-runners")).toContain(
    "HTTP 500: bb_conductor/bb_conductor",
  );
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

// HERDRAPP-66: Open as space, which the runner module adds to the project (project.action).
const spaceButton = (copy: any) => find(copy.middle(), "project-action-space");
const spaceReason = (copy: any) => find(copy.middle(), "project-action-reason-space");

test("Open as space opens the project's checkout", async () => {
  const copy = await opened();
  expect(spaceReason(copy)).toBeUndefined();
  env.calls.length = 0;
  click(spaceButton(copy));
  await flush(1);
  // the project is in front: the space's terminals come forward
  expect(runs()).toEqual([
    ["layout.select", { stack: "center", child: "main" }],
    ["space.new", { name: "acme-shop", folder: "/work/acme-shop", machine: "" }],
  ]);
});

test("without a checkout Open as space is off and says why, also below the buttons", async () => {
  const copy = await opened({ runners: [] });
  const why = "You have no runner in this project";
  expect(spaceButton(copy).calls.disabled).toEqual([true]);
  expect(spaceButton(copy).calls.on_click).toBeUndefined();
  expect(spaceButton(copy).calls.tooltip).toEqual([why]);
  expect(texts(spaceReason(copy))).toEqual([why]);
});

test("Open as space follows its machine and a runner that appears", async () => {
  const w = world({ jsonapi: { projects: [SHOP, API], runners: [RUNNERS[0]] } });
  await Promise.all([tickets.ready(), runners.load(), state.loadChoices()]);
  const copy = await mounted();
  await show();
  let notified = 0;
  const poll = () => {
    for (const timer of env.timers.filter((x) => x.every && x.ms === 300))
      timer.fn({ notify: () => notified++, spawn() {} });
  };
  const changed = () => {
    notified = 0;
    poll();
    return notified;
  };
  const worker = (layout: string) => {
    env.machines = [
      { name: null, layout: "ready" },
      { name: "worker", layout },
    ];
  };
  poll();
  expect(changed()).toBe(0);
  expect(spaceButton(copy).calls.disabled).toBeUndefined();
  worker("unavailable");
  expect(changed()).toBe(1);
  expect(spaceButton(copy).calls.disabled).toEqual([true]);
  expect(texts(spaceReason(copy))).toEqual(["cw-framework: Not reachable: Herdr cannot reach it"]);
  worker("ready");
  expect(changed()).toBe(1);
  expect(spaceButton(copy).calls.disabled).toBeUndefined();
  worker("unavailable");
  changed();
  w.runners.push({ ...RUNNERS[1] });
  await runners.load();
  expect(changed()).toBe(2); // the header's button, and the list in Properties
  expect(spaceButton(copy).calls.disabled).toBeUndefined();
  expect(spaceReason(copy)).toBeUndefined();
});

// HERDRAPP-68 AC7: the overview above the main thread, which one can fold.
const overview = () => findNode(env.layout, "project-overview");
const resizes = () => runs().filter(([c]: any) => c === "layout.resize");

test("the fold control leaves the header and brings the overview back", async () => {
  const copy = await opened();
  env.calls.length = 0;
  click(find(copy.middle(), "project-fold"));
  expect(env.shared["bakers.overviewFolded"]).toBe(true);
  expect(resizes()).toEqual([["layout.resize", { id: "project-overview", px: 48 }]]);
  let root = copy.middle();
  expect(find(root, "project-header").calls.h).toEqual([48]);
  expect(texts(root)).toEqual([
    "acme-shop",
    "ACMESHOP",
    "Acme Inc",
    "Open on the web",
    "Open as space",
  ]);
  env.calls.length = 0;
  click(find(root, "project-fold"));
  expect(env.shared["bakers.overviewFolded"]).toBe(false);
  expect(resizes()).toEqual([["layout.resize", { id: "project-overview", weight: 1 }]]);
  root = copy.middle();
  expect(section(root, "project-description")).toEqual(["DESCRIPTION", "The shop of acme"]);
});

test("a folded overview the user drags larger, or a new layout, unfolds it", async () => {
  const copy = await opened();
  click(find(copy.middle(), "project-fold"));
  fireTimers(300);
  expect(env.shared["bakers.overviewFolded"]).toBe(true); // layout() may not tell the fold yet
  overview().size = { px: 48 };
  setSystemTime(Date.now() + 3000);
  fireTimers(300);
  expect(env.shared["bakers.overviewFolded"]).toBe(true);
  overview().size = { px: 200 };
  fireTimers(300);
  expect(env.shared["bakers.overviewFolded"]).toBe(false);
  expect(find(copy.middle(), "project-description")).toBeDefined();
});

test("the overview takes the keyboard when it is asked to, once, and only in front", async () => {
  const copy = await opened();
  let taken = 0;
  copy.inner.handle.focus = () => taken++;
  env.shared["bakers.keyboard"] = { by: "tree", at: Date.now() };
  fireTimers(300);
  expect(taken).toBe(0);
  env.shared["bakers.keyboard"] = { by: "detail", at: Date.now() + 1 };
  fireTimers(300);
  fireTimers(300);
  expect(taken).toBe(1);
  env.shared["bakers.front"] = null;
  findNode(env.layout, "center").active = "detail-ticket";
  env.shared["bakers.keyboard"] = { by: "detail", at: Date.now() + 2 };
  fireTimers(300);
  expect(taken).toBe(1);
});
