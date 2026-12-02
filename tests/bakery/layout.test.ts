// The Bakery layout and keys: every block a bakers route (plan map M1), the keys of plan map M3.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
  BAKERS_KEYS,
  BAKERY_ROUTES,
  LEGACY_BAKERY_KEYS,
  migrateBakeryKeys,
} from "../../scripts/layout.js";
import { load } from "../harness";

const { viewOf } = await import("../../mods/bakers/core/router.js");
const { get } = await import("../../mods/bakers/core/registry.js");

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const layout = () => JSON.parse(read("layouts/bakery.json"));

/** Every node with a `content`, depth first. */
function blocks(node: any, out: any[] = []): any[] {
  if (node.content) out.push(node);
  for (const c of node.children ?? []) blocks(c, out);
  return out;
}

test("the Bakery layout's geometry", () => {
  const l = layout();
  for (const b of blocks(l)) b.content = "<content>";
  expect(l).toMatchSnapshot();
});

test("the Bakery layout's blocks", () => {
  expect(blocks(layout()).map((b) => [b.id, b.content])).toEqual([
    ["side", { mod: "bakers", props: { view: "shell.side" } }],
    ["top", { mod: "bakers", props: { view: "shell.top" } }],
    ["ticket-head", { mod: "bakers", props: { view: "ticket.head" } }],
    ["chat", { mod: "bakers", props: { view: "chat.screen" } }],
    ["overview", { mod: "bakers", props: { view: "ticket.overview" } }],
    ["ticket", { mod: "bakers", props: { view: "ticket.page" } }],
    ["asks", { mod: "bakers", props: { view: "ask.screen", page: true } }],
    [
      "tab-panes",
      {
        tab: "active",
        pane: {
          gap: 6,
          radius: 8,
          border: { width: 1, color: "border" },
          focus: { width: 1, color: "muted" },
        },
      },
    ],
  ]);
});

const M3 = {
  "cmd-t": "tab.new",
  "cmd-w": "bakers.close-tab",
  "cmd-shift-n": "bakers.pal:new",
  "cmd-1": "tab.select:1",
  "cmd-2": "tab.select:2",
  "cmd-3": "tab.select:3",
  "cmd-4": "tab.select:4",
  "cmd-5": "tab.select:5",
  "cmd-6": "tab.select:6",
  "cmd-7": "tab.select:7",
  "cmd-8": "tab.select:8",
  "cmd-9": "tab.select:9",
  "cmd-shift-[": "tab.prev",
  "cmd-shift-]": "tab.next",
  "ctrl-tab": "bakers.switcher",
  "ctrl-shift-tab": "bakers.switcher:prev",
  "cmd-alt-up": "space.prev",
  "cmd-alt-down": "space.next",
  "cmd-ctrl-shift-left": "bakers.move-left",
  "cmd-ctrl-shift-right": "bakers.move-right",
  "ctrl-`": "bakers.terminal",
  "cmd-shift-r": "bakers.resources",
  "cmd-b": "bakers.sidebar",
  "cmd-=": "app.zoom_in",
  "cmd--": "app.zoom_out",
  "cmd-0": "app.zoom_reset",
  "cmd-,": "app.settings",
  "cmd-shift-,": "bakers.settings",
  "cmd-/": "app.help",
  "cmd-alt--": "bakers.text-smaller",
  "cmd-alt-=": "bakers.text-larger",
  "cmd-alt-0": "bakers.text-default",
  "cmd-shift-k": "bakers.switcher:open",
  "cmd-k": "bakers.actions",
  "cmd-shift-a": "bakers.asks",
  "cmd-shift-t": "bakers.overview",
  "cmd-shift-i": "bakers.pal:needs",
  "cmd-shift-o": "bakers.pal:tickets",
};

test("the Bakery keys (plan map M3)", () => {
  const keys = JSON.parse(read("layouts/bakery.keys.json"));
  expect(keys).toEqual({ "layout:bakery": M3 });
  expect(Object.keys(keys["layout:bakery"])).toHaveLength(38);
  // The same chords as before, each with the migration's target for its old default.
  expect(Object.keys(M3)).toEqual(Object.keys(LEGACY_BAKERY_KEYS["layout:bakery"]));
  expect(migrateBakeryKeys(LEGACY_BAKERY_KEYS, ["layout:bakery"]).keys["layout:bakery"]).toEqual(
    M3,
  );
});

// Copied from tests-bakery/skeleton.test.mjs (its layout and key cases), for the bakers mod.

test("every Bakery block names a registered route", async () => {
  await load("bakers/main.js");
  const mods = blocks(layout()).filter((b) => b.content.mod);
  expect(mods.filter((b) => b.content.mod !== "bakers").map((b) => b.id)).toEqual([]);
  expect(mods.filter((b) => !viewOf(b.content.props?.view)).map((b) => b.id)).toEqual([]);
  // Settings is a dialog, not a block.
  expect(mods.map((b) => b.content.props.view).sort()).toEqual([
    "ask.screen",
    "chat.screen",
    "shell.side",
    "shell.top",
    "ticket.head",
    "ticket.overview",
    "ticket.page",
  ]);
  expect(
    blocks(layout())
      .filter((b) => !b.content.mod)
      .map((b) => [b.id, b.content.tab]),
  ).toEqual([["tab-panes", "active"]]);
});

test("only top has window_drag: it sits above the screens (#16)", () => {
  // A drag that selects chat text must not move the window; the screens are never window_drag.
  const drag: string[] = [];
  const walk = (n: any) => {
    if (n.window_drag) drag.push(n.id);
    for (const c of n.children ?? []) walk(c);
  };
  const l = layout();
  walk(l);
  expect(drag).toEqual(["top"]);
  const work = l.children.find((c: any) => c.id === "work");
  expect(work.children.map((c: any) => c.id).slice(0, 3)).toEqual(["top", "ticket-head", "screen"]);
});

test("every bakers.<name> in layout:bakery has a bakery.command", async () => {
  await load("bakers/main.js");
  const keys = JSON.parse(read("layouts/bakery.keys.json"))["layout:bakery"];
  const targets = Object.values(keys as Record<string, string>).filter((a) =>
    a.startsWith("bakers."),
  );
  expect(targets.length).toBeGreaterThan(0);
  const missing = targets.filter((a) => !get("bakery.command", a.slice(7).split(":")[0]));
  expect(missing).toEqual([]);
  // As dispatch: a binding with ":arg" names a command that takes one, a binding without names one that
  // does not need one ("optional" takes both).
  const wrongArity = targets.filter((a) => {
    const cmd = get("bakery.command", a.slice(7).split(":")[0]);
    return cmd.arg !== "optional" && Boolean(cmd.arg) !== a.includes(":");
  });
  expect(wrongArity).toEqual([]);
});

test("the bakers layout's keys are untouched", () => {
  expect(BAKERS_KEYS).toEqual({
    "cmd-b": "layout.toggle:sidebar",
    "cmd-shift-t": "bakers.panel",
    "cmd-shift-o": "bakers.goto",
    "cmd-shift-b": "bakers.tickets",
    "cmd-shift-n": "bakers.new",
    "cmd-k": "bakers.actions",
  });
  // The Bakery's keys stay in their layout's section: nothing reaches the global one.
  expect(Object.keys(JSON.parse(read("layouts/bakery.keys.json")))).toEqual(["layout:bakery"]);
  expect(migrateBakeryKeys({ global: BAKERS_KEYS }, ["layout:bakery"])).toEqual({
    keys: { global: BAKERS_KEYS },
    changed: [],
  });
});

test("BAKERY_ROUTES covers every legacy view", () => {
  // mods/bakery/main.js VIEWS, as it was before the legacy mods were removed.
  const names = [
    "top",
    "side",
    "chat",
    "termbar",
    "overview",
    "menu",
    "settings",
    "resources",
    "ticket",
    "tickethead",
    "context",
    "palette",
  ];
  expect(Object.keys(BAKERY_ROUTES).sort()).toEqual(
    [...names.map((n) => `bakery:${n}`), "bakers-ask:", "bakers-switcher:"].sort(),
  );
  const routes = Object.values(BAKERY_ROUTES);
  expect(new Set(routes).size).toBe(routes.length);
});
