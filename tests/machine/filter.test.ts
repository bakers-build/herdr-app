// The Machines filter of the Tickets list: its control, its popup and what the list then shows.
import { beforeEach, expect, test } from "bun:test";
import { MACHINES, RUNNERS, world } from "../fixtures/runners";
import { activeSpace, list as tickets, resetMod } from "../fixtures/shop";
import {
  click,
  env,
  fetched,
  find,
  findText,
  fireTimers,
  flush,
  load,
  mount,
  reset,
  texts,
} from "../harness";

const state: any = await import("../../mods/bakers/machine/state.js");
const store: any = await import("../../mods/bakers/runner/store.js");
const { machineRows, machinesLabel }: any = await import(
  "../../mods/bakers/machine/presenter/filter.js"
);

beforeEach(() => {
  reset();
  resetMod();
});

const T = (n: number, runner: string | null) => ({
  ...tickets[0],
  id: `t${n}`,
  identifier: `M-${n}`,
  state: "plan",
  frozen: false,
  runner,
});
/** On cw-framework, on vps, without a runner, on a runner the user does not see. */
const ON = [T(1, "c1"), T(2, "c3"), T(3, null), T(4, "gone")];

async function copyOf(view: string, o: { read?: boolean; tickets?: any[]; machines?: any[] } = {}) {
  activeSpace();
  const w = world({
    jsonapi: { tickets: o.tickets ?? ON, ...(o.machines ? { machines: o.machines } : {}) },
  });
  if (o.read !== false) await store.load();
  const Bakers = await load("bakers/main.js");
  const copy = mount(Bakers, { view, overlay: "overlay-7" });
  await flush();
  return Object.assign(copy, { w });
}
const shown = (root: any) => ["M-1", "M-2", "M-3", "M-4"].filter((id) => find(root, `row-${id}`));
const choose = (...ids: string[]) => {
  env.shared["bakers.machines"] = ids;
};
const closed = () => env.calls.some((c) => c.fn === "closeOverlay" && c.args[0] === "overlay-7");

test("AC8: a chosen machine, No machine, or both; an unknown runner only without a choice", async () => {
  const copy = await copyOf("ticket.list");
  expect(shown(copy.render())).toEqual(["M-1", "M-2", "M-3", "M-4"]);
  choose("m1");
  expect(shown(copy.render())).toEqual(["M-1"]);
  choose("none");
  expect(shown(copy.render())).toEqual(["M-3"]);
  choose("m1", "none", "m3");
  expect(shown(copy.render())).toEqual(["M-1", "M-2", "M-3"]);
});

test("the control stands right after Projects, names the choice and opens the popup", async () => {
  const copy = await copyOf("ticket.list");
  let root = copy.render();
  const ids = find(root, "filter-bar").nodes.map((n: any) => n?.calls?.id?.[0]);
  expect(ids.slice(0, 3)).toEqual(["filter-projects", "filter-machines", "filter-my-runs"]);
  expect(texts(find(root, "filter-machines"))).toEqual(["Machines: all"]);
  choose("m3", "m1");
  root = copy.render();
  expect(texts(find(root, "filter-machines"))).toEqual(["Machines: vps +1"]);
  expect(find(root, "filter-machines").calls.border_color).toEqual(["accent"]);
  env.calls.length = 0;
  click(find(root, "filter-machines"));
  expect(env.calls.filter((c) => c.fn === "openOverlay").map((c) => c.args[0])).toEqual([
    { mod: "bakers", props: { view: "machine.filter" }, kind: "popup", width: 300 },
  ]);
});

test("the label: all, one, the first and how many more, none", () => {
  expect(machinesLabel([], [])).toBe("Machines: all");
  const all = [{ uuid: "a", name: "vps" }];
  expect(machinesLabel(["a"], all)).toBe("Machines: vps");
  expect(machinesLabel(["a", "none"], all)).toBe("Machines: vps +1");
  expect(machinesLabel(["none"], all)).toBe("Machines: none");
  expect(machinesLabel(["gone"], all)).toBe("Machines: 1 chosen");
});

test("AC9: All machines, No machine, then the machines by name with connection and load", async () => {
  await copyOf("ticket.list", {
    machines: [...MACHINES, { id: "m4", name: "Bare", address: null, max: 2, taken: 1 }],
  });
  env.machines.push({ name: "vps", layout: "unavailable" });
  choose("m1");
  expect(machineRows().map((r: any) => [r.label, r.hint, r.current])).toEqual([
    ["All machines", undefined, false],
    ["No machine", undefined, false],
    ["Bare", "No SSH address · 1/2", false],
    ["✓ cw-framework", "Connected · 7/20", true],
    ["cw-macbook", "This computer", false],
    ["vps", "Not reachable · 0/4", false],
  ]);
});

test("AC9: a click chooses and unchooses and keeps the popup open; it does nothing else", async () => {
  const copy = await copyOf("machine.filter");
  env.calls.length = 0;
  click(find(copy.render(), "pick-m3"));
  click(find(copy.render(), "pick-none"));
  expect(env.shared["bakers.machines"]).toEqual(["m3", "none"]);
  expect(texts(find(copy.render(), "pick-none"))[0]).toBe("✓ No machine");
  click(find(copy.render(), "pick-m3"));
  expect(env.shared["bakers.machines"]).toEqual(["none"]);
  expect(closed()).toBe(false);
  expect(env.calls.filter((c) => ["exec", "hc", "run", "fetch"].includes(c.fn))).toEqual([]);
  click(find(copy.render(), "pick-all"));
  expect(env.shared["bakers.machines"]).toEqual([]);
  expect(closed()).toBe(true);
});

test("the popup before the machines were read, and when that failed", async () => {
  const copy = await copyOf("machine.filter", { read: false });
  expect(findText(copy.render(), "Loading machines…")).toBeDefined();
  state.setMachines({ error: new Error("no answer") });
  expect(findText(copy.render(), "Machines could not be loaded: no answer")).toBeDefined();
  expect(find(copy.render(), "pick-all")).toBeDefined();
  state.setMachines({ error: null, updated: 1 });
  expect(findText(copy.render(), "No readable machines")).toBeDefined();
});

test("a choice while the runners are not read: loading, never that nothing matches", async () => {
  choose("m1");
  const copy = await copyOf("ticket.list", { read: false });
  expect(findText(copy.render(), "Loading tickets…")).toBeDefined();
  choose("none"); // needs no runner to be known
  expect(shown(copy.render())).toEqual(["M-3"]);
  choose("m1");
  state.setMachines({ error: new Error("the runners are gone") });
  expect(texts(copy.render()).join(" ")).toContain("the runners are gone");
  // Retry reads them again
  click(find(copy.render(), "retry"));
  await store.serveRequested();
  await flush();
  expect(shown(copy.render())).toEqual(["M-1"]);
});

test("Clear, the bakers button and the status click empty the choice and keep the projects", async () => {
  const copy = await copyOf("ticket.list");
  env.shared["bakers.projects"] = ["p1"];
  choose("m1");
  click(find(copy.render(), "filter-clear"));
  expect(env.shared["bakers.machines"]).toEqual([]);
  const Bakers = await load("bakers/main.js");
  choose("m1");
  click(find(mount(Bakers, { view: "shell.rail" }).render(), "rail-bakers"));
  expect(env.shared["bakers.machines"]).toEqual([]);
  const Status: any = (await import("../../mods/bakers/ticket/view/status.js")).default;
  choose("m1");
  new Status().click();
  expect(env.shared["bakers.machines"]).toEqual([]);
  expect(env.shared["bakers.projects"]).toEqual(["p1"]);
});

test("a chosen machine that is gone leaves the choice after a good load, not after a failed one", async () => {
  const { w } = await copyOf("ticket.list");
  choose("m1", "m3", "none");
  w.machines.splice(0, w.machines.length, MACHINES[0]);
  const fetch = env.fetch;
  env.fetch = async () => {
    throw new Error("offline");
  };
  await store.load();
  expect(env.shared["bakers.machines"]).toEqual(["m1", "m3", "none"]);
  env.fetch = fetch;
  world({ jsonapi: { machines: [MACHINES[0]], runners: RUNNERS } });
  await store.load();
  expect(env.shared["bakers.machines"]).toEqual(["m1", "none"]);
  world({ jsonapi: { machines: [], runners: [] } });
  await store.load();
  expect(env.shared["bakers.machines"]).toEqual(["m1", "none"]);
});

test("Recently closed asks the server for the chosen machines, and anew for another choice", async () => {
  const done = [
    { ...T(1, "c1"), closed: true, state: "done" },
    { ...T(2, "c3"), closed: true, state: "done" },
    { ...T(3, null), closed: true, state: "done" },
  ];
  env.shared["bakers.filter"] = { state: "closed" };
  choose("m1", "none");
  const copy = await copyOf("ticket.list", { tickets: done, read: false });
  expect(shown(copy.render())).toEqual(["M-1", "M-3"]);
  choose("m3");
  env.calls.length = 0;
  fireTimers(300);
  await flush();
  expect(shown(copy.render())).toEqual(["M-2"]);
  expect(fetched().some((u) => u.includes("conductor_id.machine.id"))).toBe(true);
});
