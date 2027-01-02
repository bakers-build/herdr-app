// project/pins: which projects are pinned, and the switch that shows only them, kept by Herdr's shared state.
import { beforeEach, expect, test } from "bun:test";
import { resetMod } from "../fixtures/shop";
import { env, reset } from "../harness";

const pins: any = await import("../../mods/bakers/project/pins.js");
const { version }: any = await import("../../mods/bakers/core/signal.js");

beforeEach(() => {
  reset();
  resetMod();
});

test("a project pinned twice is pinned once, and unpinning takes it away", () => {
  expect(pins.pins()).toEqual([]);
  pins.setPinned("p1", true);
  pins.setPinned("p1", true);
  expect(pins.pins()).toEqual(["p1"]);
  expect(pins.isPinned("p1")).toBe(true);
  expect(pins.isPinned("p2")).toBe(false);
  pins.setPinned("p1", false);
  expect(pins.pins()).toEqual([]);
});

test("pins and the switch stand in Herdr's shared state, and a change tells the views", () => {
  const before = version();
  pins.setPinned("p1", true);
  pins.setPinnedOnly(true);
  expect(env.shared["bakers.pins"]).toEqual(["p1"]);
  expect(env.shared["bakers.pinnedOnly"]).toBe(true);
  expect(version()).toBe(before + 2);
  expect(pins.pinnedOnly()).toBe(true);
});

test("a stored value of another shape reads as no pin and the switch off", () => {
  env.shared["bakers.pins"] = "p1";
  env.shared["bakers.pinnedOnly"] = "yes";
  expect(pins.pins()).toEqual([]);
  expect(pins.pinnedOnly()).toBe(false);
  env.shared["bakers.pins"] = ["p1", 7, null];
  expect(pins.pins()).toEqual(["p1"]);
});
