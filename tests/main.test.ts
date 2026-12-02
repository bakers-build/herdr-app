// The bakers mod's entry point evaluated as Herdr would: real source, stubbed globals.
import { beforeEach, expect, test } from "bun:test";
import { BAKERY_ROUTES } from "../scripts/layout.js";
import { load, mount, reset, texts } from "./harness";

const { all, get, _resetForTests } = await import("../mods/bakers/core/registry.js");
const { registerAll } = await import("../mods/bakers/main.js");

beforeEach(reset);

// The Bakery's routes and its contribution routes (plan map M1): tests/bakery/routes.test.ts covers them.
const BAKERY = new Set([
  ...Object.values(BAKERY_ROUTES),
  "phone.section",
  "chat.summary-settings",
  "project.groups",
  "chat.terminal-button",
  "ticket.switcher-button",
  "ask.side-item",
  "ticket.side-item",
]);

test("bakers routes each placement to its view by props().view", async () => {
  const Bakers = await load("bakers/main.js");
  const names = all("route")
    .map((d: any) => d.id)
    .filter((id: string) => !BAKERY.has(id));
  expect([...names].sort()).toEqual([
    "dialog",
    "menu",
    "project.button",
    "project.picker",
    "shell.rail",
    "shell.status",
    "shell.tabs",
    "ticket.actions",
    "ticket.context",
    "ticket.label-picker",
    "ticket.list",
    "ticket.rail",
    "ticket.run",
    "ticket.status",
  ]);
  for (const view of names) {
    const copy = mount(Bakers, { view, ticket: "SHOP-41", items: [] });
    expect(copy.inner).toBeDefined();
    expect(copy.render()).toBeDefined();
  }
});

test("router renders a message for an unknown view", async () => {
  const Bakers = await load("bakers/main.js");
  const root = mount(Bakers, { view: "nope" }).render();
  expect(texts(root)).toEqual(["bakers: unknown view"]);
});

test('an unknown view draws "bakers: unknown view"', async () => {
  const Bakers = await load("bakers/main.js");
  const copy = mount(Bakers, { view: "no.such.route" });
  expect(copy.inner).toBe(null);
  expect(texts(copy.render())).toEqual(["bakers: unknown view"]);
});

test("registerAll fills lists, forms and actions", () => {
  _resetForTests();
  registerAll();
  expect(all("list").map((d: any) => d.id)).toEqual(["needs-me", "open", "closed"]);
  expect(get("form", "create")).toBeTruthy();
  expect(get("form", "cancel")).toBeTruthy();
  expect(get("action", "project.choose")).toBeTruthy();
  expect(get("action", "form.open")).toBeTruthy();
  expect(get("action", "ticket.showAgent")).toBeTruthy();
  expect(get("action", "tabs.closeAll")).toBeNull();
  expect(get("action", "tabs.closeFinished")).toBeNull();
  expect(get("route", "ticket.view")).toBeNull();
});

test("the project button is a header.tool; the sidebar kinds are gone", () => {
  _resetForTests();
  registerAll();
  expect(all("header.tool")).toEqual([{ id: "project.picker", order: 0, route: "project.button" }]);
  expect(all("sidebar.section")).toEqual([]);
  expect(all("sidebar.tool")).toEqual([]);
});
