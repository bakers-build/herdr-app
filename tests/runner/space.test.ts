// Open as space: shows the Herdr space of a project's checkout, makes one, or asks which.
import { beforeEach, expect, test } from "bun:test";
import { RUNNERS, world } from "../fixtures/runners";
import { resetMod } from "../fixtures/shop";
import { env, reset, runs } from "../harness";

const store: any = await import("../../mods/bakers/runner/store.js");
const { whyNoCheckout }: any = await import("../../mods/bakers/runner/checkout.js");
const { perform }: any = await import("../../mods/bakers/core/actions.js");
const { findNode }: any = await import("../../mods/bakers/core/herdr.js");

beforeEach(() => {
  reset();
  resetMod();
});

/** Reads the runners and forgets the calls that took. */
async function served(runners: any[] = RUNNERS) {
  world({ jsonapi: { runners } });
  await store.load();
  env.calls.length = 0;
}
const space = (id: string, folder: string, machine: string | null = null, active = false) => ({
  id,
  name: "renamed",
  folder,
  machine,
  active,
  tabs: [],
});
const mine = (id: string, folder: string) => ({ ...RUNNERS[1], id, folder });
const open = () => perform(["space.open", "p1"]);
const made = (folder: string, machine = "") => [
  ["space.new", { name: "acme-shop", folder, machine }],
];

test("AC3: without a space one is made here, also while a space elsewhere is active", async () => {
  await served();
  await open();
  expect(runs()).toEqual(made("/work/acme-shop"));
  env.calls.length = 0;
  env.spaces = [space("s1", "/srv", "worker", true)];
  await open();
  expect(runs()).toEqual(made("/work/acme-shop"));
});

test("AC3: the only checkout is on another machine", async () => {
  await served([RUNNERS[0]]);
  await open();
  expect(runs()).toEqual(made("/projects/acme-shop", "worker"));
});

test("AC2: the space of the checkout is shown, whatever its name", async () => {
  await served();
  env.spaces = [space("s1", "/else"), space("s7", "/work/acme-shop/")];
  await open();
  expect(runs()).toEqual([["space.select", { id: "s7" }]]);
});

test("AC2: the space on another machine is shown by that machine's Herdr name", async () => {
  await served([RUNNERS[0]]);
  env.spaces = [space("s1", "/projects/acme-shop"), space("s2", "/projects/acme-shop", "worker")];
  await open();
  expect(runs()).toEqual([["space.select", { id: "s2" }]]);
});

test("AC4: ~ is my home, in the runner's folder and in the space's", async () => {
  await served([mine("a", "~/shop")]);
  await open();
  expect(runs()).toEqual(made("/home/dev/shop"));
  for (const folder of ["/home/dev/shop", "~/shop/"]) {
    env.calls.length = 0;
    env.spaces = [space("s7", folder)];
    await open();
    expect(runs()).toEqual([["space.select", { id: "s7" }]]);
  }
});

test("AC2: the same folder elsewhere, a longer name or no folder is no match", async () => {
  await served();
  env.spaces = [
    space("s1", "/work/acme-shop", "worker"),
    space("s2", "/work/acme-shop-api"),
    space("s3", ""),
  ];
  await open();
  expect(runs()).toEqual(made("/work/acme-shop"));
});

test("AC4: a space without a folder starts in the home folder", async () => {
  await served([mine("a", "~")]);
  env.spaces = [space("s7", "")];
  await open();
  expect(runs()).toEqual([["space.select", { id: "s7" }]]);
});

test("of two matching spaces the active one stays, else the first shows", async () => {
  await served();
  env.spaces = [space("s1", "/work/acme-shop"), space("s2", "/work/acme-shop", null, true)];
  await open();
  expect(runs()).toEqual([["space.select", { id: "s2" }]]);
  env.calls.length = 0;
  env.spaces = env.spaces.map((s) => ({ ...s, active: false }));
  await open();
  expect(runs()).toEqual([["space.select", { id: "s1" }]]);
});

test("AC5: several checkouts are asked about, this computer first; a choice opens it", async () => {
  await served([RUNNERS[0], mine("a", "/work/b"), mine("b", "/work/a")]);
  await open();
  const here = (folder: string) => ({
    folder,
    herdr: null,
    machine: "This computer",
    name: "acme-shop",
  });
  const there = {
    folder: "/projects/acme-shop",
    herdr: "worker",
    machine: "cw-framework",
    name: "acme-shop",
  };
  const heading = (label: string) => ({ label, heading: true, disabled: true });
  const row = (c: any) => ({ label: c.folder, sub: true, action: ["space.show", c] });
  const items: any[] = [
    heading("This computer"),
    row(here("/work/a")),
    row(here("/work/b")),
    heading("cw-framework"),
    row(there),
  ];
  expect(env.calls).toEqual([
    {
      fn: "openOverlay",
      args: [
        { mod: "bakers", kind: "popup", width: 420, props: { view: "menu", width: 420, items } },
      ],
    },
  ]);
  env.calls.length = 0;
  env.spaces = [space("s7", "/work/b")];
  await perform(items[2].action);
  await perform(items[4].action);
  expect(runs()).toEqual([
    ["space.select", { id: "s7" }],
    ...made("/projects/acme-shop", "worker"),
  ]);
});

test("AC9: the machine went away before the press: a message with the reason, no space", async () => {
  await served();
  env.machines = [];
  await open();
  expect(whyNoCheckout("p1")).toContain("Not set up in Herdr");
  expect(env.calls).toEqual([
    {
      fn: "notify",
      args: [{ title: "No space opened", body: whyNoCheckout("p1"), level: "warning" }],
    },
  ]);
});

test("with an open project in front the terminals come forward, also for the active space", async () => {
  await served();
  findNode(env.layout, "center").active = "detail-project";
  env.spaces = [space("s7", "/work/acme-shop", null, true)];
  await open();
  expect(runs()).toEqual([
    ["layout.select", { stack: "center", child: "main" }],
    ["space.select", { id: "s7" }],
  ]);
  env.calls.length = 0;
  env.shared["bakers.front"] = undefined;
  env.spaces = [];
  await open();
  expect(runs()).toEqual([
    ["layout.select", { stack: "center", child: "main" }],
    ...made("/work/acme-shop"),
  ]);
});
