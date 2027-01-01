// The rows of a ticket in the modal Spaces: one per runner that worked on it, with the worktree of its
// newest run that has one.
import { beforeEach, expect, test } from "bun:test";
import { RUNNERS, world } from "../fixtures/runners";
import { resetMod } from "../fixtures/shop";
import { click, env, find, flush, load, mount, reset, runs, texts } from "../harness";

const { getStore, ready, serveRequested }: any = await import("../../mods/bakers/ticket/store.js");
const runners: any = await import("../../mods/bakers/runner/store.js");
const { ticketSpaces, whyNoTicketSpace }: any = await import(
  "../../mods/bakers/ticket/presenter/spaces.js"
);
const { openTicket }: any = await import("../../mods/bakers/ticket/tabs.js");
const { version }: any = await import("../../mods/bakers/core/signal.js");
const { get }: any = await import("../../mods/bakers/core/registry.js");

beforeEach(() => {
  reset();
  resetMod();
});

const ID = "SHOP-7";
const at = (n: number) => new Date(Date.UTC(2026, 0, n)).toISOString();
/** Run n of the ticket on a runner, ended unless told otherwise. */
const run = (n: number, runner: string | null, o: any = {}) => ({
  id: `r${n}`,
  number: n,
  state: "succeeded",
  agent: "claude",
  started_at: at(n),
  closed: true,
  runner,
  folder: `/work/tree-${n}`,
  ...o,
});
/** Reads the ticket with these runs, and the runners unless told not to. */
async function served(
  its: any[],
  { runnersToo = true, read = true, state = "review", jsonapi = {} }: any = {},
) {
  const ticket = {
    id: "u7",
    identifier: ID,
    title: "T",
    state,
    labels: [],
    closed: false,
    runs: its,
  };
  const w = world({ jsonapi: { tickets: [ticket], ...jsonapi } });
  await ready();
  if (runnersToo) await runners.load();
  if (read) await getStore().ensure(ID);
  return w;
}
const nothing = (why: string) => {
  expect(ticketSpaces(ID)).toEqual([]);
  expect(whyNoTicketSpace(ID)).toBe(why);
};

test("AC6: a row per runner with the folder of its newest run, named after the ticket", async () => {
  await served([run(1, "c2"), run(2, "c1"), run(3, "c2", { folder: "/work/tree-3/" })]);
  expect(ticketSpaces(ID)).toEqual([
    {
      runner: "c2",
      label: "cw-macbook · acme-shop",
      online: true,
      owner: null,
      at: "m2",
      herdr: null,
      machine: "This computer",
      folder: "/work/tree-3",
      name: ID,
      reason: null,
    },
    {
      runner: "c1",
      label: "cw-framework · acme-shop",
      online: false,
      owner: null,
      at: "m1",
      herdr: "worker",
      machine: "cw-framework",
      folder: "/work/tree-2",
      name: ID,
      reason: null,
    },
  ]);
});

test("AC6: a newest run without a folder leaves the older one's", async () => {
  await served([run(1, "c2"), run(2, "c2", { folder: null, state: "claimed", closed: false })]);
  expect(ticketSpaces(ID)).toMatchObject([{ folder: "/work/tree-1", reason: null }]);
});

test("AC6: a run in a VM cannot be opened, also after an older one outside", async () => {
  for (const runtime of ["microsandbox", "sbx"]) {
    reset();
    resetMod();
    await served([run(1, "c2"), run(12, "c2", { runtime })]);
    expect(ticketSpaces(ID)).toMatchObject([
      {
        folder: "/work/tree-12",
        reason: "Run 12 worked in a VM: its files are not on the machine",
      },
    ]);
  }
});

test("AC6: a run on the machine itself or in Docker can be opened", async () => {
  for (const runtime of ["docker", "host", null]) {
    reset();
    resetMod();
    await served([run(1, "c2", { runtime })]);
    expect(ticketSpaces(ID)[0].reason).toBeNull();
  }
});

test("another person's runner names its owner", async () => {
  await served([run(1, "c3")]);
  env.machines = [...env.machines, { name: "vps", layout: "ready" }];
  expect(ticketSpaces(ID)).toMatchObject([{ runner: "c3", owner: "pg" }]);
});

test("a runner whose machine moved on: the run's machine counts", async () => {
  await served([run(1, "c1")], {
    jsonapi: { runners: [{ ...RUNNERS[0], label: "moved" }] },
  });
  expect(ticketSpaces(ID)).toMatchObject([{ label: "moved", at: "m1", herdr: "worker" }]);
});

test("AC8: no run has a folder", async () => {
  const why = "The folder of this ticket is not known: no run has worked yet";
  await served([]);
  nothing(why);
  reset();
  resetMod();
  await served([run(1, "c2", { folder: null })]);
  nothing(why);
});

test("AC8: its machine is not connected", async () => {
  await served([run(1, "c1"), run(2, "c1")]);
  env.machines = [{ name: null, layout: "ready" }];
  nothing("cw-framework: Not set up in Herdr");
});

test("AC8: a run whose runner is not readable, and runners not read yet", async () => {
  await served([run(1, null)]);
  nothing("The machine of this ticket's runs is not known");
  reset();
  resetMod();
  await served([run(1, "c2")], { runnersToo: false });
  nothing("Loading the runners…");
});

test("a ticket that is not read yet says so", () => {
  expect(ticketSpaces(ID)).toEqual([]);
  expect(whyNoTicketSpace(ID)).toBe("Loading SHOP-7…");
});

/** The modal of the ticket, as its menu opens it. */
const modal = () =>
  mount(get("route", "runner.spaces").view, {
    view: "runner.spaces",
    of: "ticket",
    id: ID,
    overlay: "o1",
  });

test("AC6: the modal of a ticket has no controls of a runner; AC8: without a row it says why", async () => {
  await served([run(1, "c2")]);
  const root = modal().render();
  expect(texts(root)[0]).toBe("Spaces: SHOP-7");
  expect(find(root, "runner-c2-stop")).toBeUndefined();
  expect(find(root, "space-c2-open").calls.on_click).toBeDefined();
  env.machines = [];
  expect(texts(modal().render())).toContain("cw-macbook: Not set up in Herdr");
});

test("AC10: Open makes the space, and the ticket's tab stays", async () => {
  await served([run(1, "c2")]);
  openTicket(ID);
  const tabs = structuredClone(env.shared["bakers.openTabs"]);
  expect(JSON.stringify(tabs)).toContain(ID);
  env.calls.length = 0;
  click(find(modal().render(), "space-c2-open"));
  await flush();
  expect(runs().filter(([c]: any) => c.startsWith("space."))).toEqual([
    ["space.new", { name: ID, folder: "/work/tree-1", machine: "" }],
  ]);
  expect(env.shared["bakers.openTabs"]).toEqual(tabs);
});

/** The modal, opened from the actions palette on the ticket, which reads it apart from the store. */
async function fromPalette() {
  const Bakers = await load("bakers/main.js");
  const palette = mount(Bakers, { view: "ticket.actions", ticket: ID, overlay: "o0" });
  await flush();
  click(find(palette.render(), "action-spaces"));
  await flush();
  const spec: any = env.calls.filter((c) => c.fn === "openOverlay").at(-1)?.args[0];
  return mount(Bakers, { ...spec.props, overlay: "o1" });
}

test("AC6: from the palette, on a ticket nothing has read yet, the modal gets its row", async () => {
  await served([run(1, "c2")], { read: false });
  const view = await fromPalette();
  expect(texts(view.render())).toContain("Loading SHOP-7…");
  await serveRequested(); // the window task
  expect(find(view.render(), "space-c2-open")?.calls.on_click).toBeDefined();
});

test("AC8: when that read fails the modal says why, and opened again it reads again", async () => {
  await served([run(1, "c2")], { read: false });
  const view = await fromPalette();
  const real = env.fetch;
  env.fetch = async () => {
    throw new Error("network down");
  };
  await serveRequested();
  const said = texts(view.render()).join(" ");
  expect(said).toContain("SHOP-7: ");
  expect(said).toContain("network down");
  env.fetch = real;
  const again = modal();
  expect(texts(again.render())).toContain("Loading SHOP-7…");
  await serveRequested();
  expect(find(again.render(), "space-c2-open")).toBeDefined();
});

test("a ticket that is read already is not read again for the modal", async () => {
  await served([run(1, "c2")]);
  env.calls.length = 0;
  modal();
  await serveRequested();
  expect(env.calls.filter((c) => c.fn === "fetch")).toEqual([]);
});

test("AC10: Open gives a ticket without a tab one, which leads back, behind the terminals", async () => {
  await served([run(1, "c2")]);
  env.shared["bakers.openTabs"] = [];
  click(find(modal().render(), "space-c2-open"));
  await flush();
  expect(env.shared["bakers.openTabs"]).toEqual([{ kind: "ticket", id: ID }]);
  expect(runs().map(([c]: any) => c)).toEqual(["space.new"]);
});

/** The ticket is read with `its`, then a run comes that nothing tells the app of, and a Refresh reads
 *  only the list: no folder is in it. */
async function outdated(its: any[], next: any) {
  await served(its);
  its.push(next);
  await getStore().refresh();
}

test("AC6: after a Refresh, a ticket read before its first run gets its row", async () => {
  await outdated([], run(1, "c2"));
  const view = await fromPalette();
  expect(texts(view.render())).toContain("Loading SHOP-7…");
  await serveRequested();
  expect(ticketSpaces(ID)).toMatchObject([{ folder: "/work/tree-1", reason: null }]);
  expect(find(view.render(), "space-c2-open")?.calls.on_click).toBeDefined();
});

test("AC6: after a Refresh, a ticket read at an older run opens the newest run's folder", async () => {
  await outdated([run(1, "c2")], run(2, "c2"));
  const view = await fromPalette();
  // the older folder must not open while the newer one is on its way
  const row = find(view.render(), "space-c2");
  expect(find(row, "space-c2-open").calls.on_click).toBeUndefined();
  expect(texts(row)).toContain("The ticket is being read again…");
  await serveRequested();
  click(find(view.render(), "space-c2-open"));
  await flush();
  expect(runs().filter(([c]: any) => c === "space.new")).toEqual([
    ["space.new", { name: ID, folder: "/work/tree-2", machine: "" }],
  ]);
});

/** A run that came and went, and a round of changes that names it. */
async function cameAndWent(its: any[]) {
  const late = new Date(Date.now() + 86_400_000).toISOString();
  its.push(run(2, "c2", { changed: late, ended_at: late }));
  env.calls.length = 0;
  await getStore().readChanges();
  await flush();
}
const ownReads = () =>
  env.calls.filter(
    (c) => c.fn === "fetch" && String(c.args[0]).includes("/bb_ticket/bb_ticket/u7"),
  );

test("a run that came and went since the ticket was read gives the modal its folder", async () => {
  const its = [run(1, "c2")];
  await served(its);
  await cameAndWent(its);
  expect(ownReads()).toEqual([]);
  modal();
  await serveRequested();
  expect(ownReads()).toHaveLength(1);
  expect(ticketSpaces(ID)).toMatchObject([{ folder: "/work/tree-2", reason: null }]);
});

test("an open modal hears of a run that came and went", async () => {
  const its = [run(1, "c2")];
  await served(its);
  const view = modal();
  await serveRequested();
  const before = version();
  await cameAndWent(its);
  expect(version()).toBeGreaterThan(before);
  const told = version();
  await getStore().readChanges();
  expect(version()).toBe(told);
  view.render();
  await serveRequested();
  expect(ownReads()).toHaveLength(1);
  expect(ticketSpaces(ID)).toMatchObject([{ folder: "/work/tree-2" }]);
});

test("AC6: when that read fails the older rows open again, under the reason", async () => {
  await outdated([run(1, "c2")], run(2, "c2"));
  const view = modal();
  env.fetch = async () => {
    throw new Error("network down");
  };
  await serveRequested();
  const said = texts(view.render());
  const at = said.findIndex((x) => x.includes("network down"));
  expect(at).toBeGreaterThan(0);
  expect(at).toBeLessThan(said.indexOf("This computer"));
  expect(find(view.render(), "space-c2-open").calls.on_click).toBeDefined();
});

test("AC8: a Refresh after the failed read has the open modal read the ticket again", async () => {
  await served([run(1, "c2")], { read: false });
  const view = modal();
  const real = env.fetch;
  env.fetch = async () => {
    throw new Error("network down");
  };
  await serveRequested();
  await flush();
  expect(texts(view.render()).join()).toContain("network down");
  await serveRequested(); // the failure waits: nothing asks again by itself
  expect(texts(view.render()).join()).toContain("network down");
  env.fetch = real;
  await getStore().refresh();
  await flush();
  await serveRequested();
  expect(find(view.render(), "space-c2-open")).toBeDefined();
});

test("AC10, AC12: a refused Open gives the ticket no tab", async () => {
  const w = await served([run(1, "c2")]);
  env.shared["bakers.openTabs"] = [];
  w.folder = async () => ({ code: 1, stdout: "", stderr: "" });
  click(find(modal().render(), "space-c2-open"));
  await flush();
  expect(env.calls.some((c) => c.fn === "notify")).toBe(true);
  expect(env.shared["bakers.openTabs"]).toEqual([]);
});
