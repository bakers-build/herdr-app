// The Bakery's routes and contribution routes (plan map M1) and what a registered one must do.
// `every registered Bakery route mounts` is scaffolding: it loops over no route until Task 10
// registers shell.menu.
import { afterEach, expect, test } from "bun:test";
import { BAKERY_ROUTES } from "../../scripts/layout.js";
import { load, mount, texts } from "../harness";
import { SCENES, type Scene, cleanup } from "./scenes";

const { viewOf } = await import("../../mods/bakers/core/router.js");

// The plan's modules, those that exist and those still planned.
const MODULES = ["ticket", "project", "shell", "ask", "chat", "phone", "resources"];
// The contribution routes (no legacy block): tests/main.test.ts leaves them to this file.
const CONTRIBUTIONS = [
  "phone.section",
  "chat.summary-settings",
  "project.groups",
  "chat.terminal-button",
  "ticket.switcher-button",
  "ask.side-item",
  "ticket.side-item",
];
// A contribution's fixture: the first scene that draws it (its `needs`).
const host = (route: string) => SCENES.find((s) => s.needs?.includes(route));

afterEach(cleanup);

test("each Bakery route names a module", () => {
  const bad = Object.values(BAKERY_ROUTES).filter(
    (r) => !MODULES.some((m) => r.startsWith(`${m}.`)),
  );
  expect(bad).toEqual([]);
});

test("each contribution route names a module and has a scene that draws it", () => {
  expect(CONTRIBUTIONS.filter((r) => !MODULES.some((m) => r.startsWith(`${m}.`)))).toEqual([]);
  expect(CONTRIBUTIONS.filter((r) => !host(r))).toEqual([]);
});

test("every route of BAKERY_ROUTES is registered", async () => {
  await load("bakers/main.js");
  expect(Object.values(BAKERY_ROUTES).filter((r) => viewOf(r) === null)).toEqual([]);
  expect(CONTRIBUTIONS.filter((r) => viewOf(r) === null)).toEqual([]);
});

test("every registered Bakery route mounts through Bakers.init", async () => {
  const Bakers = await load("bakers/main.js");
  const routes: [string, Scene | undefined][] = [
    ...Object.entries(BAKERY_ROUTES).map(([key, route]): [string, Scene | undefined] => [
      route,
      SCENES.find((s) => s.key === key),
    ]),
    ...CONTRIBUTIONS.map((route): [string, Scene | undefined] => [route, host(route)]),
  ];
  for (const [route, sc] of routes) {
    const View = viewOf(route);
    if (!View) continue;
    expect(View.length).toBe(0);
    sc?.setup();
    const copy = mount(Bakers, { view: route, ...sc?.props });
    expect(texts(copy.render())).not.toContain("bakers: unknown view");
    cleanup();
  }
});
