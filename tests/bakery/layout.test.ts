// The Bakery layout and keys as today's files have them, and the route for every legacy view (plan map M1).
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { BAKERY_ROUTES } from "../../scripts/layout.js";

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
    ["side", { mod: "bakery", props: { view: "side" } }],
    ["top", { mod: "bakery", props: { view: "top" } }],
    ["ticket-head", { mod: "bakery", props: { view: "tickethead" } }],
    ["chat", { mod: "bakery", props: { view: "chat" } }],
    ["overview", { mod: "bakery", props: { view: "overview" } }],
    ["ticket", { mod: "bakery", props: { view: "ticket" } }],
    ["asks", { mod: "bakers-ask", props: { page: true } }],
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

test("the Bakery keys", () => {
  const keys = JSON.parse(read("layouts/bakery.keys.json"));
  expect(keys).toEqual({
    "layout:bakery": {
      "cmd-t": "tab.new",
      "cmd-w": "tab.close",
      "cmd-shift-n": "bakery.pal:new",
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
      "ctrl-tab": "mod.open:bakers-switcher",
      "ctrl-shift-tab": "tab.prev",
      "cmd-alt-up": "space.prev",
      "cmd-alt-down": "space.next",
      "cmd-ctrl-shift-left": "bakery.move-left",
      "cmd-ctrl-shift-right": "bakery.move-right",
      "ctrl-`": "bakery.terminal",
      "cmd-shift-r": "bakery.resources",
      "cmd-b": "bakery.sidebar",
      "cmd-=": "app.zoom_in",
      "cmd--": "app.zoom_out",
      "cmd-0": "app.zoom_reset",
      "cmd-,": "app.settings",
      "cmd-shift-,": "bakery.settings",
      "cmd-/": "app.help",
      "cmd-alt--": "bakery.text-smaller",
      "cmd-alt-=": "bakery.text-larger",
      "cmd-alt-0": "bakery.text-default",
      "cmd-shift-k": "mod.open:bakers-switcher",
      "cmd-k": "bakery.actions",
      "cmd-shift-a": "bakery.asks",
      "cmd-shift-t": "bakery.overview",
      "cmd-shift-i": "bakery.pal:needs",
      "cmd-shift-o": "bakery.pal:tickets",
    },
    "mod:bakers-switcher": {
      "ctrl-tab": "bakers-switcher.next",
      "ctrl-shift-tab": "bakers-switcher.prev",
    },
  });
  expect(Object.keys(keys["layout:bakery"])).toHaveLength(38);
});

test("BAKERY_ROUTES covers every legacy view", () => {
  const src = read("mods/bakery/main.js");
  const views = /const VIEWS = \{([^}]*)\}/.exec(src)?.[1] ?? "";
  const names = [...views.matchAll(/^\s*(\w+):/gm)].map((m) => m[1]);
  expect(names.length).toBeGreaterThan(0);
  expect(Object.keys(BAKERY_ROUTES).sort()).toEqual(
    [...names.map((n) => `bakery:${n}`), "bakers-ask:", "bakers-switcher:"].sort(),
  );
  const routes = Object.values(BAKERY_ROUTES);
  expect(new Set(routes).size).toBe(routes.length);
});
