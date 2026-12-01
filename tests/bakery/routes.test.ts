// The Bakery's routes (plan map M1) and what a registered one must do. `every registered Bakery route
// mounts` is scaffolding: it loops over no route until Task 10 registers shell.menu.
import { afterEach, expect, test } from "bun:test";
import { BAKERY_ROUTES } from "../../scripts/layout.js";
import { load, mount, texts } from "../harness";
import { SCENES, cleanup } from "./scenes";

const { viewOf } = await import("../../mods/bakers/core/router.js");

// The plan's modules, those that exist and those still planned.
const MODULES = ["ticket", "project", "shell", "ask", "chat", "phone", "resources"];

afterEach(cleanup);

test("each Bakery route names a module", () => {
  const bad = Object.values(BAKERY_ROUTES).filter(
    (r) => !MODULES.some((m) => r.startsWith(`${m}.`)),
  );
  expect(bad).toEqual([]);
});

test("every registered Bakery route mounts through Bakers.init", async () => {
  const Bakers = await load("bakers/main.js");
  for (const [key, route] of Object.entries(BAKERY_ROUTES)) {
    const View = viewOf(route);
    if (!View) continue;
    expect(View.length).toBe(0);
    const sc = SCENES.find((s) => s.key === key);
    sc?.setup();
    const copy = mount(Bakers, { view: route, ...sc?.props });
    expect(texts(copy.render())).not.toContain("bakers: unknown view");
    cleanup();
  }
});
