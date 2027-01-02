// ticket/my-dot: the projects whose green dot is on, and that it goes off with the last run.
import { beforeEach, expect, test } from "bun:test";
import { resetMod } from "../fixtures/shop";
import { env, reset } from "../harness";

const dot: any = await import("../../mods/bakers/ticket/my-dot.js");
const { version }: any = await import("../../mods/bakers/core/signal.js");

beforeEach(() => {
  reset();
  resetMod();
  dot._resetForTests();
});

test("it is on for the projects it was switched on for, and only a difference tells the views", () => {
  const before = version();
  dot.setOnlyMine("p1", true);
  dot.setOnlyMine("p1", true);
  dot.setOnlyMine("p2", true);
  expect(dot.onlyMine()).toEqual(["p1", "p2"]);
  expect(version()).toBe(before + 2);
  dot.setOnlyMine("p1", false);
  expect(dot.onlyMine()).toEqual(["p2"]);
});

test("it is not kept over a restart: nothing of it is shared", () => {
  dot.setOnlyMine("p1", true);
  expect(env.calls.filter((c) => c.fn === "setShared")).toEqual([]);
});

test("it goes off where no run of mine is left, and stays elsewhere", () => {
  dot.setOnlyMine("p1", true);
  dot.setOnlyMine("p2", true);
  const before = version();
  dot.dropEnded(new Set(["p2"]));
  expect(dot.onlyMine()).toEqual(["p2"]);
  expect(version()).toBe(before + 1);
  dot.dropEnded(new Set(["p2"]));
  expect(version()).toBe(before + 1);
});
