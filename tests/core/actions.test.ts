// What a menu item does when it is chosen: in the menu's copy, which ends with the choice, or in the one
// that stays.
import { beforeEach, expect, test } from "bun:test";
import { world } from "../fixtures/runners";
import { live, resetMod } from "../fixtures/shop";
import { cx, env, fetched, flush, hostCall, mount, reset, retire } from "../harness";

const { perform }: any = await import("../../mods/bakers/core/actions.js");
const { _resetForTests, takeWork }: any = await import("../../mods/bakers/core/signal.js");
await import("../../mods/bakers/main.js"); // it registers the actions

beforeEach(() => {
  reset();
  resetMod();
  _resetForTests();
});

/** Chooses an action in an overlay, which closes with the choice. */
async function chosen(action: any[]) {
  takeWork(cx()); // the status block is there
  await hostCall("overlay", () => {
    mount(class {}, { overlay: "overlay-1" });
    void perform(action, cx());
  });
  retire("overlay");
}

test("Execute chosen in an overlay runs in the copy that stays", async () => {
  env.terminals = [live("t7", "SHOP-41", { cwd: "/w" })];
  const started = () => env.calls.filter((c) => c.fn === "hc").length;
  await chosen(["ticket.execute", "SHOP-41"]);
  expect(started()).toBe(0);
  takeWork(cx());
  await flush();
  expect(started()).toBe(1);
});

test("a period chosen in a menu is read by the copy that stays", async () => {
  world({ jsonapi: {} });
  const reads = () => fetched().filter((u) => u.includes("project_overview")).length;
  await chosen(["project.period", "p1", "week"]);
  expect(reads()).toBe(0);
  takeWork(cx());
  await flush();
  expect(reads()).toBe(1);
});

test("an action that only opens something runs at once", async () => {
  await chosen(["form.open", "thread-create", { project: "p1" }]);
  expect(env.calls.filter((c) => c.fn === "openOverlay")).toHaveLength(1);
});
