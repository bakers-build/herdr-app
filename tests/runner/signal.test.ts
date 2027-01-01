// runner/signal: the file a runner touches after a write, in the checkouts of this computer.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { RUNNERS, world } from "../fixtures/runners";
import { resetMod } from "../fixtures/shop";
import { env, fetched, flush, reset } from "../harness";

const store: any = await import("../../mods/bakers/runner/store.js");
const checkout: any = await import("../../mods/bakers/runner/checkout.js");
const { signalTask }: any = await import("../../mods/bakers/runner/signal.js");
const { all, define }: any = await import("../../mods/bakers/core/registry.js");
const stale: any = await import("../../mods/bakers/core/stale.js");

const START = Date.now();
let rounds = 0;
beforeEach(() => {
  reset();
  resetMod();
  setSystemTime(new Date(START));
  rounds = 0;
  define("reads", "spy", {
    types: ["spied"],
    onScreen: () => true,
    read: async () => void rounds++,
  });
});
afterEach(() => setSystemTime());

const HERE = "/work/acme-shop/.bakers";
const mine = (id: string, folder: string | null, machineId = "m2") => ({
  ...RUNNERS[1],
  id,
  folder,
  machineId,
});
async function served(runners: any[] = [RUNNERS[1]]) {
  const w = world({ jsonapi: { runners } });
  await store.load();
  return w;
}
/** The window's look, `s` seconds after the start. */
const look = async (s = 0) => {
  setSystemTime(new Date(START + s * 1000));
  await signalTask().run();
  await flush(2);
};
const watched = () => env.watches.map((w) => w.path);
const open = () => env.watches.filter((w) => !w.cancelled).map((w) => w.path);
const last = () => env.watches[env.watches.length - 1];
/** The rounds of reads the signals so far lead to. */
const asked = async () => {
  await flush(2);
  await stale.serve(Date.now() + 1000);
  return rounds;
};

test("the touched file asks for what changed and the folder is watched again", async () => {
  await served();
  await look();
  expect(watched()).toEqual([HERE]);
  expect(await asked()).toBe(0);
  last().answer([`${HERE}/ui-refresh`]);
  expect(await asked()).toBe(1);
  expect(watched()).toEqual([HERE, HERE]); // at once, without a look
  last().answer([HERE]); // Herdr's "everything"
  expect(await asked()).toBe(2);
  expect(watched()).toHaveLength(3);
});

test("another file in .bakers does nothing", async () => {
  await served();
  await look();
  last().answer([`${HERE}/settings.json`, `${HERE}/ui-refresh.tmp`]);
  expect(await asked()).toBe(0);
  expect(watched()).toEqual([HERE, HERE]);
});

test("a checkout of two runners is watched once, however often it is looked at", async () => {
  await served([mine("a", "/work/shop"), mine("b", "/work/shop/"), mine("c", "~/a")]);
  expect(checkout.localFolders()).toEqual(["/home/dev/a", "/work/shop"]);
  await look();
  await look(5);
  expect(watched()).toEqual(["/home/dev/a/.bakers", "/work/shop/.bakers"]);
});

test("a runner on another machine, of someone else or without a folder is not watched", async () => {
  await served([RUNNERS[0], RUNNERS[2], { ...RUNNERS[1], owner: "u-pg" }, mine("d", null)]);
  await look();
  expect(watched()).toEqual([]);
});

test("a missing folder is tried again after 30 s, without a request", async () => {
  await served();
  await look();
  env.calls.length = 0;
  last().fail(new Error("No such folder"));
  await flush(2);
  for (const s of [5, 25, 29]) await look(s);
  expect(watched()).toHaveLength(1);
  await look(30);
  expect(watched()).toHaveLength(2);
  expect(await asked()).toBe(0);
  expect(fetched()).toEqual([]);
});

test("a runner that went has its watch cancelled, and that tells nothing", async () => {
  const w = await served([RUNNERS[1], mine("b", "/work/b")]);
  await look();
  expect(open()).toEqual([HERE, "/work/b/.bakers"]);
  w.runners.shift();
  await store.load();
  await look(5);
  expect(open()).toEqual(["/work/b/.bakers"]);
  expect(watched()).toHaveLength(2);
  expect(await asked()).toBe(0);
});

test("an empty batch does not spin: one call per look", async () => {
  await served();
  await look();
  for (const s of [5, 10]) {
    last().answer([]);
    await flush(4);
    const before = watched().length;
    await look(s);
    expect(watched()).toHaveLength(before + 1);
  }
  expect(await asked()).toBe(0);
});

test("a new status block watches again: Herdr cancelled the old one's", async () => {
  await served();
  const tasks = all("window.task").map((t: any) => t.id);
  expect(tasks.indexOf("runner.signal.start")).toBeGreaterThanOrEqual(0);
  expect(tasks.indexOf("runner.signal.start")).toBeLessThan(tasks.indexOf("runner.signal"));
  const task = (id: string) => all("window.task").find((t: any) => t.id === id);
  expect([task("runner.signal.start").every, task("runner.signal").every]).toEqual([
    undefined,
    5000,
  ]);
  const block = async () => {
    await task("runner.signal.start").run();
    await task("runner.signal").run();
    await flush(2);
  };
  await block();
  const [old] = env.watches;
  await block();
  expect(watched()).toEqual([HERE, HERE]);
  old.answer([`${HERE}/ui-refresh`]); // too late: the new one tells
  expect(await asked()).toBe(0);
  expect(watched()).toHaveLength(2);
});
