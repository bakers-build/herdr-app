// The refresh beside Herdr's footer goes while the sidebar is only a rail.
import { beforeEach, expect, test } from "bun:test";
import { resetMod } from "../fixtures/shop";
import { cx, env, reset, runs } from "../harness";

const { findNode, withoutNode }: any = await import("../../mods/bakers/core/herdr.js");
const registry: any = await import("../../mods/bakers/core/registry.js");
const { syncFoot }: any = await import("../../mods/bakers/shell/foot.js");

beforeEach(() => {
  reset();
  resetMod();
});

const T0 = 1_000_000;
const wide = (px: number) => {
  findNode(env.layout, "sidebar").size = { px };
};
const block = () => findNode(env.layout, "bakers-refresh");
const told = () => runs().filter(([, o]: any) => o?.id === "bakers-refresh");

test("in the rail it is hidden, once; at the tree's width it is shown again, once", () => {
  syncFoot(T0);
  expect(told()).toEqual([]);
  wide(44);
  syncFoot(T0 + 250);
  syncFoot(T0 + 500); // the layout still tells the old state
  block().hidden = true;
  syncFoot(T0 + 750);
  expect(told()).toEqual([["layout.hide", { id: "bakers-refresh" }]]);
  wide(280);
  syncFoot(T0 + 1000);
  syncFoot(T0 + 1250);
  block().hidden = false;
  syncFoot(T0 + 9000);
  expect(told().slice(1)).toEqual([["layout.show", { id: "bakers-refresh" }]]);
});

test("what Herdr did not take is asked again", () => {
  wide(44);
  syncFoot(T0);
  syncFoot(T0 + 10_000);
  expect(told()).toHaveLength(2);
});

test("hidden in the rail before a restart, it comes back with the width", () => {
  block().hidden = true;
  syncFoot(T0);
  expect(told()).toEqual([["layout.show", { id: "bakers-refresh" }]]);
});

test("a layout without it is left alone", () => {
  env.layout = withoutNode(env.layout, "bakers-refresh");
  wide(44);
  syncFoot(T0);
  expect(told()).toEqual([]);
});

test("the window's tick looks", () => {
  wide(44);
  registry.get("window.task", "shell.front").run(cx());
  expect(told()).toEqual([["layout.hide", { id: "bakers-refresh" }]]);
});
