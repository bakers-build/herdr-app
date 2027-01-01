import { beforeEach, expect, test } from "bun:test";
import { counted, env, flush, load, mount, reset, runs, texts } from "../harness";

import { activeSpace, backend, resetMod } from "../fixtures/shop";

const { signal }: any = await import("../../mods/bakers/core/signal.js");
const { findNode }: any = await import("../../mods/bakers/core/herdr.js");

beforeEach(() => {
  reset();
  resetMod();
});

test("status: the last update only; a click does nothing", async () => {
  const Bakers = await load("bakers/main.js");
  activeSpace();
  backend();
  const view = mount(Bakers, { view: "shell.status" });
  await flush();
  const root = view.render();
  expect(texts(root)).toEqual(["updated 1m ago"]);
  expect(root.calls.text_size).toEqual([11]);
  expect(env.shared["bakers.myRuns"]).toMatchObject({ count: 1, ids: ["SHOP-41"] });
  expect(root.calls.on_click).toBeUndefined();
  expect(root.calls.cursor_pointer).toBeUndefined();
});

test("status: bakers offline when the CLI is missing", async () => {
  const Bakers = await load("bakers/main.js");
  activeSpace();
  const view = mount(Bakers, { view: "shell.status" });
  await flush();
  expect(texts(view.render())).toEqual(["bakers offline"]);
});

test("status: the tickets are read at the start, not on an interval", async () => {
  const Bakers = await load("bakers/main.js");
  activeSpace();
  backend();
  mount(Bakers, { view: "shell.status" });
  await flush();
  expect(registry.get("window.task", "ticket.refresh")?.every).toBeUndefined();
});

test("a window task without an interval runs once", async () => {
  await load("bakers/main.js");
  registry._resetForTests();
  let ran = 0;
  registry.define("window.task", "once", { run: () => void ran++ });
  mount(Status, { view: "shell.status" });
  await flush();
  expect(env.timers).toEqual([]);
  expect(ran).toBe(1);
});

test("the status block redraws when something changed", async () => {
  await load("bakers/main.js");
  registry._resetForTests();
  const { c, redraws } = counted();
  new Status().init({}, c);
  await flush();
  const before = redraws();
  signal();
  await flush();
  expect(redraws()).toBe(before + 1);
});

test("status: global keys open Go to ticket, the tree and the open ticket", async () => {
  const Bakers = await load("bakers/main.js");
  activeSpace();
  backend();
  env.shared["bakers.selected"] = "SHOP-41";
  findNode(env.layout, "sidebar").hidden = true;
  env.commands.push("goto", "tickets", "panel");
  mount(Bakers, { view: "shell.status" });
  await flush();
  const overlay = env.calls.find((c) => c.fn === "openOverlay")?.args[0] as any;
  expect(overlay).toMatchObject({
    mod: "bakers",
    props: { view: "ticket.actions", page: "tickets" },
    kind: "window",
    width: 480,
  });
  expect(runs()).toContainEqual(["layout.show", { id: "sidebar" }]);
  expect(runs()).toContainEqual(["layout.select", { stack: "center", child: "detail-ticket" }]);
});

const registry = await import("../../mods/bakers/core/registry.js");
const { default: Status } = await import("../../mods/bakers/shell/view/status.js");

const sidebarLayout = (hidden: boolean) => ({
  id: "root",
  children: [{ id: "sidebar", hidden, size: { px: 220 }, children: [] }],
});

test("a command dispatches to its registered handler with width and left", async () => {
  await load("bakers/main.js");
  const seen: unknown[][] = [];
  registry.define("command", "probe", { run: (...a: unknown[]) => void seen.push(a) });
  env.layout = sidebarLayout(false);
  env.commands.push("probe:a:b");
  mount(Status, { view: "shell.status" });
  await flush();
  expect(seen).toEqual([["a:b", { width: 1440, left: 220 }]]);
});

test("an unknown command does nothing", async () => {
  await load("bakers/main.js");
  env.commands.push("nonesuch:x");
  mount(Status, { view: "shell.status" });
  await flush();
  expect(env.calls.filter((c) => c.fn === "run" || c.fn === "openOverlay")).toEqual([]);
});

test("status with no items draws an empty block", async () => {
  await load("bakers/main.js");
  registry._resetForTests();
  const view = mount(Status, { view: "shell.status" });
  await flush();
  const root = view.render();
  expect(texts(root)).toEqual([]);
});

test("a contribution naming an unregistered route is skipped; the valid one still draws and the loops start", async () => {
  await load("bakers/main.js");
  registry._resetForTests();
  const ran: string[] = [];
  registry.define("route", "probe.ok", {
    view: class {
      render() {
        ran.push("ok");
        return [];
      }
    },
  });
  registry.define("status.item", "typo", { order: 0, route: "probe.missing" });
  registry.define("status.item", "ok", { order: 1, route: "probe.ok" });
  registry.define("window.task", "t", { every: 1000, run: () => void ran.push("task") });
  const view = mount(Status, { view: "shell.status" });
  await flush();
  view.render();
  expect(ran).toContain("task");
  expect(ran).toContain("ok");
});
