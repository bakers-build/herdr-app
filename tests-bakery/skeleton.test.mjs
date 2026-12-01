import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import Bakery from "../mods/bakery/main.js";
import { textOf } from "./stub/ui.mjs";
import { fakeCx } from "./fake-cx.mjs";
import { fake, reset } from "./stub/herdr.mjs";

const layout = JSON.parse(readFileSync(new URL("../layouts/bakery.json", import.meta.url)));
function blocks(n, out = []) {
  if (n.type === "block") out.push(n);
  (n.children || []).forEach((c) => {
    blocks(c, out);
  });
  return out;
}

test("every layout block shows the bakery mod with a known view, or the shown tab", () => {
  const mods = blocks(layout).filter((b) => b.content.mod);
  // The asks screen is the bakers-ask mod; every other block is a view of the bakery mod.
  assert.deepEqual(
    mods.filter((b) => b.content.mod !== "bakery").map((b) => [b.id, b.content.mod]),
    [["asks", "bakers-ask"]],
  );
  const views = mods.filter((b) => b.content.mod === "bakery").map((b) => b.content.props.view);
  assert.deepEqual(
    views.sort(),
    ["chat", "overview", "side", "ticket", "tickethead", "top"],
    "settings is a dialog, not a block",
  );
  assert.deepEqual(
    blocks(layout)
      .filter((b) => !b.content.mod)
      .map((b) => [b.id, b.content.tab]),
    [["tab-panes", "active"]],
  );
});

test("only the top bar moves the window: it sits above the screens, and no screen block has window_drag (#16)", () => {
  // A drag that selects chat text must not move the window. A press stop above the text would keep the window
  // still but makes the text unselectable (Herdr 0.1.13+), so the screens must not be window_drag at all.
  const drag = [];
  const walk = (n) => {
    if (n.window_drag) drag.push(n.id);
    (n.children || []).forEach(walk);
  };
  walk(layout);
  assert.deepEqual(drag, ["top"]);
  const work = layout.children.find((c) => c.id === "work");
  assert.deepEqual(
    work.children.map((c) => c.id).slice(0, 3),
    ["top", "ticket-head", "screen"],
    "the bar and the ticket head are above the screen stack",
  );
});

test("keys.json binds only commands that exist, in the bakery layout's section only", () => {
  const keys = JSON.parse(readFileSync(new URL("../layouts/bakery.keys.json", import.meta.url)));
  // Not mod:bakery: with it, no key worked at all.
  // The switcher's own section holds the keys that cycle its list while it is open.
  assert.deepEqual(Object.keys(keys), ["layout:bakery", "mod:bakers-switcher"]);
  const mine = [
    "terminal",
    "actions",
    "asks",
    "needs",
    "move-left",
    "move-right",
    "sidebar",
    "overview",
    "settings",
    "resources",
    "text-smaller",
    "text-larger",
    "text-default",
  ];
  const pages = ["needs", "tickets", "new"]; // bakery.pal:<page>: the palette on a page
  for (const [key, action] of Object.entries(keys["layout:bakery"])) {
    if (!action.startsWith("bakery.")) continue;
    const c = action.slice("bakery.".length);
    assert.ok(
      c.startsWith("pal:") ? pages.includes(c.slice(4)) : mine.includes(c),
      `${key}: ${action}`,
    );
  }
  for (const [key, action] of Object.entries(keys["mod:bakers-switcher"]))
    assert.match(action, /^bakers-switcher\.(next|prev)$/, key);
});

test("each view renders, and an unknown view says so", () => {
  reset(); // other files leave rows in the shared fake (bakers.tickets without a project)
  for (const view of ["top", "side", "chat", "overview", "ticket", "tickethead", "settings"]) {
    fake.props = { view };
    const m = new Bakery();
    m.init(undefined, fakeCx());
    assert.ok(m.render(fakeCx()), view);
  }
  fake.props = { view: "nope" };
  const m = new Bakery();
  m.init(undefined, fakeCx());
  assert.match(textOf(m.render(fakeCx())), /unknown view "nope"/);
});

test("the screens under the top bar note the whole window's height, bar included (the floating sidebar uses it)", async () => {
  const { reset, fake: f } = await import("./stub/herdr.mjs");
  const { BAR_H } = await import("../mods/bakery/top.js");
  const { KEY_WIN_H } = await import("../mods/bakery/state.js");
  for (const view of ["chat", "overview"]) {
    reset();
    f.props = { view };
    const m = new Bakery();
    const cx = fakeCx();
    m.init(undefined, cx);
    const root = m.render(cx);
    const find = (el) => {
      if (!el || typeof el !== "object") return null;
      if (el._h?.on_size_change) return el;
      for (const k of el.kids || []) {
        const r = find(k);
        if (r) return r;
      }
      return null;
    };
    const el = find(root);
    assert.ok(el, `${view} listens for its size`);
    el._h.on_size_change({ width: 900, height: 764 }, cx);
    assert.equal(f.shared[KEY_WIN_H], 764 + BAR_H, view);
  }
});
