// Coming back to the window asks what changed (core/back.js).
import { afterAll, beforeEach, expect, test } from "bun:test";
import { cx, env, flush, reset } from "../harness";

const back: any = await import("../../mods/bakers/core/back.js");
const list: any = await import("../../mods/bakers/core/changes.js");
const registry: any = await import("../../mods/bakers/core/registry.js");
const stale: any = await import("../../mods/bakers/core/stale.js");

const T0 = 1_000_000;
let reads: { full: boolean }[] = [];
const probe = () =>
  registry.define("reads", "probe", {
    types: ["x"],
    onScreen: () => true,
    stale() {},
    read: async (o: any) => void reads.push(o),
    drop() {},
    behind: () => [],
    one: async () => {},
    failed() {},
  });

beforeEach(() => {
  reset();
  registry._resetForTests();
  stale._resetForTests();
  list._resetForTests();
  back._resetForTests();
  reads = [];
  probe();
});
afterAll(reset); // the registry as the mod fills it, for the files after this one

/** One look of the window's task at `ms`, and what it asked for read. Null: there is no window. */
async function look(active: boolean | null, ms: number) {
  env.window = active === null ? null : { platform: "macos", active };
  back.lookBack(T0 + ms);
  await stale.serve(Date.now() + 1000); // past the time a round gathers
  await flush(2);
  return reads.length;
}

test("the first look and a window that stays active ask nothing", async () => {
  expect(await look(true, 0)).toBe(0);
  expect(await look(true, 250)).toBe(0);
  expect(await look(true, 60_000)).toBe(0);
});

test("the change from inactive to active asks once what changed, not for everything", async () => {
  await look(true, 0);
  expect(await look(false, 250)).toBe(0);
  expect(await look(false, 500)).toBe(0);
  expect(await look(true, 750)).toBe(1);
  expect(await look(true, 1000)).toBe(1);
  expect(reads[0].full).toBe(false);
});

test("a return within 10 s of the last question is skipped and not made up for", async () => {
  await look(false, 0);
  expect(await look(true, 1000)).toBe(1);
  await look(false, 5000);
  expect(await look(true, 10_999)).toBe(1);
  expect(await look(true, 30_000)).toBe(1);
  await look(false, 30_250);
  expect(await look(true, 30_500)).toBe(2);
  await look(false, 31_000);
  expect(await look(true, 40_500)).toBe(3); // exactly 10 s later
});

test("a start in the background asks with the first return", async () => {
  expect(await look(false, 0)).toBe(0);
  expect(await look(true, 250)).toBe(1);
});

test("no window for a moment is no return", async () => {
  await look(true, 0);
  await look(null, 250);
  expect(await look(true, 500)).toBe(0);
  await look(false, 750);
  await look(null, 1000);
  expect(await look(true, 1250)).toBe(1);
});

test("the window looks every 250 ms", () => {
  reset();
  const task = registry.get("window.task", "shell.back");
  expect(task?.every).toBe(250);
  expect(() => task.run(cx())).not.toThrow();
});
