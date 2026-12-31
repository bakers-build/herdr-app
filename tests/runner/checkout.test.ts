// The rows of a project in the modal Spaces: every runner on a machine Herdr is connected to.
import { beforeEach, expect, test } from "bun:test";
import { RUNNERS, world } from "../fixtures/runners";
import { resetMod } from "../fixtures/shop";
import { env, reset } from "../harness";

const store: any = await import("../../mods/bakers/runner/store.js");
const machines: any = await import("../../mods/bakers/machine/state.js");
const { normalized }: any = await import("../../mods/bakers/runner/presenter/spaces.js");
const checkout: any = await import("../../mods/bakers/runner/checkout.js");

beforeEach(() => {
  reset();
  resetMod();
});

async function served(runners: any[]) {
  const w = world({ jsonapi: { runners } });
  await store.load();
  return w;
}
const mine = (id: string, folder: string | null, machineId = "m2") => ({
  ...RUNNERS[1],
  id,
  folder,
  machineId,
});
const nothing = (why: string) => {
  expect(checkout.whyNoRows("p1")).toBe(why);
  expect(checkout.spaceRows("p1")).toEqual([]);
};
const broken = async () => new Response("nope", { status: 500 });

test("a folder without trailing slashes, ~ on this computer as home", () => {
  expect(normalized("/work/shop//", null)).toBe("/work/shop");
  expect(normalized("/", null)).toBe("/");
  expect(normalized("//", null)).toBe("/");
  expect(normalized("~", null)).toBe("/home/dev");
  expect(normalized("~/", null)).toBe("/home/dev");
  expect(normalized("~/shop/", null)).toBe("/home/dev/shop");
  expect(normalized("~x/shop", null)).toBe("~x/shop");
  expect(normalized("~/shop/", "worker")).toBe("~/shop");
});

test("AC1, AC2: a row per runner with machine and folder, offline too, this computer first", async () => {
  await served(RUNNERS);
  expect(checkout.spaceRows("p1")).toEqual([
    {
      runner: "c2",
      label: "cw-macbook · acme-shop",
      online: true,
      owner: null,
      at: "m2",
      herdr: null,
      machine: "This computer",
      folder: "/work/acme-shop",
      name: "acme-shop",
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
      folder: "/projects/acme-shop",
      name: "acme-shop",
      reason: null,
    },
  ]);
  expect(checkout.whyNoRows("p1")).toBeNull();
});

test("another person's runner is listed with its owner, once Herdr has the machine", async () => {
  await served([RUNNERS[2]]);
  nothing("vps: Not set up in Herdr");
  env.machines = [...env.machines, { name: "vps", layout: "ready" }];
  expect(checkout.spaceRows("p1")).toMatchObject([{ runner: "c3", owner: "pg", herdr: "vps" }]);
});

test("another project's runner does not count", async () => {
  await served([{ ...RUNNERS[1], project: "p2" }]);
  nothing("This project has no runner");
});

test("two runners of one folder are two rows; folders come in order", async () => {
  await served([mine("a", "/work/shop"), mine("b", "/work/shop/"), mine("c", "/work/a")]);
  expect(checkout.spaceRows("p1").map((r: any) => [r.runner, r.folder])).toEqual([
    ["c", "/work/a"],
    ["a", "/work/shop"],
    ["b", "/work/shop"],
  ]);
});

test("AC5: a runner without a folder keeps its row and says why it cannot open", async () => {
  await served([mine("a", null)]);
  expect(checkout.spaceRows("p1")).toMatchObject([
    { runner: "a", folder: null, reason: "The folder of this runner is not known" },
  ]);
});

test("AC5: before any read", () => nothing("Loading the runners…"));

test("AC5: the first read fails", async () => {
  world();
  env.fetch = broken;
  await store.load();
  expect(checkout.whyNoRows("p1")).toStartWith("The runners could not be read: ");
  expect(checkout.spaceRows("p1")).toEqual([]);
});

test("while it is not known who you are every runner has its owner's name", async () => {
  await served(RUNNERS);
  machines.setMachines({ me: null });
  expect(checkout.spaceRows("p1").map((r: any) => r.owner)).toEqual([
    "Pascal Glass",
    "Pascal Glass",
  ]);
});

test("AC5: a machine that is not reachable is said once", async () => {
  await served([RUNNERS[0], { ...RUNNERS[0], id: "c9", folder: "/projects/second" }]);
  env.machines = [
    { name: null, layout: "ready" },
    { name: "worker", layout: "loading" },
  ];
  nothing("cw-framework: Connecting");
});

test("AC5: several machines that are not reachable", async () => {
  await served(RUNNERS);
  env.machines = [];
  nothing(
    "cw-framework: Not set up in Herdr; cw-macbook: Not set up in Herdr; vps: Not set up in Herdr",
  );
});

test("AC5: a machine the server does not list", async () => {
  await served([mine("a", "/work/shop", "gone")]);
  nothing("The machine of a runner in this project is not known");
});

test("a later read that fails keeps the rows", async () => {
  await served(RUNNERS);
  env.fetch = broken;
  await store.load();
  expect(checkout.whyNoRows("p1")).toBeNull();
  expect(checkout.spaceRows("p1")).toHaveLength(2);
});
