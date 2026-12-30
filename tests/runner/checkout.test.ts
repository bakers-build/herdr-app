// Which checkouts of a project Herdr reaches: the folders of your own runners.
import { beforeEach, expect, test } from "bun:test";
import { RUNNERS, world } from "../fixtures/runners";
import { resetMod } from "../fixtures/shop";
import { env, reset } from "../harness";

const store: any = await import("../../mods/bakers/runner/store.js");
const machines: any = await import("../../mods/bakers/machine/state.js");
const { UNKNOWN_USER }: any = await import("../../mods/bakers/machine/model.js");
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
  expect(checkout.whyNoCheckout("p1")).toBe(why);
  expect(checkout.checkoutsOf("p1")).toEqual([]);
};
const broken = async () => new Response("nope", { status: 500 });

test("AC4: a folder without trailing slashes, ~ on this computer as home", () => {
  expect(checkout.normalized("/work/shop//", null)).toBe("/work/shop");
  expect(checkout.normalized("/", null)).toBe("/");
  expect(checkout.normalized("//", null)).toBe("/");
  expect(checkout.normalized("~", null)).toBe("/home/dev");
  expect(checkout.normalized("~/", null)).toBe("/home/dev");
  expect(checkout.normalized("~/shop/", null)).toBe("/home/dev/shop");
  expect(checkout.normalized("~x/shop", null)).toBe("~x/shop");
  expect(checkout.normalized("~/shop/", "worker")).toBe("~/shop");
});

test("AC6: own runners only, offline ones too, this computer first", async () => {
  await served(RUNNERS);
  expect(checkout.checkoutsOf("p1")).toEqual([
    { folder: "/work/acme-shop", herdr: null, machine: "This computer", name: "acme-shop" },
    { folder: "/projects/acme-shop", herdr: "worker", machine: "cw-framework", name: "acme-shop" },
  ]);
  expect(checkout.whyNoCheckout("p1")).toBeNull();
});

test("AC6: another project's runner does not count", async () => {
  await served([{ ...RUNNERS[1], project: "p2" }]);
  nothing("You have no runner in this project");
});

test("one folder counts once, folders come in order", async () => {
  await served([mine("a", "/work/shop"), mine("b", "/work/shop/"), mine("c", "/work/a")]);
  expect(checkout.checkoutsOf("p1").map((c: any) => c.folder)).toEqual(["/work/a", "/work/shop"]);
});

test("AC5: the only one here, else the only one, else none is chosen", () => {
  const here = (folder: string) => ({ folder, herdr: null, machine: "This computer", name: "s" });
  const there = (folder: string) => ({
    folder,
    herdr: "worker",
    machine: "cw-framework",
    name: "s",
  });
  expect(checkout.chosen([])).toBeNull();
  expect(checkout.chosen([here("/a"), there("/b")])).toEqual(here("/a"));
  expect(checkout.chosen([there("/b")])).toEqual(there("/b"));
  expect(checkout.chosen([here("/a"), here("/b")])).toBeNull();
  expect(checkout.chosen([here("/a"), here("/b"), there("/c")])).toBeNull();
  expect(checkout.chosen([there("/a"), there("/b")])).toBeNull();
});

test("AC7: before any read", () => nothing("Loading the runners…"));

test("AC7: the first read fails", async () => {
  world();
  env.fetch = broken;
  await store.load();
  expect(checkout.whyNoCheckout("p1")).toStartWith("The runners could not be read: ");
  expect(checkout.checkoutsOf("p1")).toEqual([]);
});

test("AC7: the user is not known", async () => {
  await served(RUNNERS);
  machines.setMachines({ me: null });
  nothing(UNKNOWN_USER);
});

test("AC7: only another person's runner", async () => {
  await served([RUNNERS[2]]);
  nothing("You have no runner in this project");
});

test("AC7: no folder", async () => {
  await served([mine("a", null)]);
  nothing("The folder of your runner in this project is not known");
});

test("AC7: a machine that is not reachable is said once", async () => {
  await served([RUNNERS[0], { ...RUNNERS[0], id: "c9", folder: "/projects/second" }]);
  env.machines = [
    { name: null, layout: "ready" },
    { name: "worker", layout: "loading" },
  ];
  nothing("cw-framework: Connecting");
});

test("AC7: several machines that are not reachable", async () => {
  await served(RUNNERS);
  env.machines = [];
  nothing("cw-framework: Not set up in Herdr; cw-macbook: Not set up in Herdr");
});

test("AC7: a machine the server does not list", async () => {
  await served([mine("a", "/work/shop", "gone")]);
  nothing("The machine of your runner in this project is not known");
});

test("a later read that fails keeps the checkouts", async () => {
  await served(RUNNERS);
  env.fetch = broken;
  await store.load();
  expect(checkout.whyNoCheckout("p1")).toBeNull();
  expect(checkout.checkoutsOf("p1")).toHaveLength(2);
});
