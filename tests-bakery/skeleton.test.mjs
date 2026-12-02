import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import Bakery from "../mods/bakery/main.js";
import { textOf } from "./stub/ui.mjs";
import { fakeCx } from "./fake-cx.mjs";
import { fake, reset } from "./stub/herdr.mjs";

const layout = JSON.parse(readFileSync(new URL("../layouts/bakery.json", import.meta.url)));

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
