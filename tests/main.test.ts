// The bakers mod's entry point evaluated as Herdr would: real source, stubbed globals.
import { beforeEach, expect, test } from "bun:test";
import { load, mount, reset, texts } from "./harness";
import { readdirSync, readFileSync } from "node:fs";

const { all, get, _resetForTests } = await import("../mods/bakers/core/registry.js");
const { registerAll } = await import("../mods/bakers/main.js");

beforeEach(reset);

test("bakers routes each placement to its view by props().view", async () => {
  const Bakers = await load("bakers/main.js");
  const names = all("route").map((d: any) => d.id);
  expect([...names].sort()).toEqual([
    "dialog",
    "menu",
    "project.context",
    "project.properties",
    "runner.spaces",
    "shell.head",
    "shell.left",
    "shell.side",
    "shell.side-body",
    "shell.status",
    "shell.tabs",
    "thread.bar",
    "thread.list",
    "thread.main",
    "ticket.actions",
    "ticket.active-filters",
    "ticket.active-runs",
    "ticket.comment",
    "ticket.comments",
    "ticket.context",
    "ticket.field-picker",
    "ticket.filter",
    "ticket.project-runs",
    "ticket.properties",
    "ticket.refresh",
    "ticket.run",
    "ticket.run-bar",
    "ticket.runs",
    "ticket.tree",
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
  expect(all("list").map((d: any) => d.id)).toEqual(["my-runs", "open", "closed"]);
  expect(get("form", "create")).toBeTruthy();
  expect(get("form", "cancel")).toBeTruthy();
  expect(get("action", "project.choose")).toBeNull();
  expect(get("action", "form.open")).toBeTruthy();
  expect(get("action", "ticket.showAgent")).toBeTruthy();
  expect(get("action", "tabs.closeAll")).toBeNull();
  expect(get("action", "tabs.closeFinished")).toBeNull();
  expect(get("route", "ticket.view")).toBeNull();
});

test("no header.tool remains (the project button became the Projects filter); the sidebar kinds are gone", () => {
  _resetForTests();
  registerAll();
  expect(all("header.tool")).toEqual([]);
  expect(get("route", "project.picker")).toBeNull();
  expect(get("route", "project.button")).toBeNull();
  expect(all("sidebar.section")).toEqual([]);
  expect(all("sidebar.tool")).toEqual([]);
});

test("nothing leads to the overlay: no source file names it", () => {
  const root = new URL("../mods/bakers/", import.meta.url).pathname;
  const files = readdirSync(root, { recursive: true, encoding: "utf8" }).filter((f) =>
    f.endsWith(".js"),
  );
  expect(files).toContain("main.js");
  const gone = /manage bakers|manage\.open|shell\.manage|bakers\.manage/i;
  expect(files.filter((f) => gone.test(readFileSync(root + f, "utf8")))).toEqual([]);
});

/** Every source file of the mod. */
const sources = (dir = new URL("../mods/bakers/", import.meta.url).pathname): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? sources(`${dir}${e.name}/`)
      : e.name.endsWith(".js")
        ? [`${dir}${e.name}`]
        : [],
  );

// An action is data, so nothing but this tells of one that is registered nowhere and does nothing.
test("every action a row, a menu or a button names is registered", () => {
  _resetForTests();
  registerAll();
  const named = sources().flatMap((file) =>
    // bakers.* are the labels of a terminal
    [...readFileSync(file, "utf8").matchAll(/\[\s*"((?!bakers\.)[a-z]+\.[a-zA-Z]+)"/g)].map(
      (m) => m[1],
    ),
  );
  expect(named.length).toBeGreaterThan(20);
  expect([...new Set(named)].filter((name) => !get("action", name))).toEqual([]);
});
