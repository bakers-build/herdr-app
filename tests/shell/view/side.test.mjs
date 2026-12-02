// The Bakery's sidebar (the route shell.side): the workspace drag, and the panel that floats over the content at the
// window's left edge. Copied from tests-bakery/space-drag.test.mjs and tests-bakery/edge.test.mjs (plan map M5),
// each under its legacy file's name.
import { test, describe, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { fake, log, reset, byId, fakeCx, space, useBakery } from "../../fixtures/bakery.ts";

const { props } = await import("herdr");
const { SideView } = await import("../../../mods/bakers/shell/view/side.js");
const { peekAtEdge, endPeek, peekClosed, toggleSidebar, sidebarShown, noteWindowHeight, BAR_H } =
  await import("../../../mods/bakers/shell/state.js");

useBakery();

// new X(cx) of the legacy views: init(props(), cx) now.
const make = (C, cx) => {
  const v = new C();
  v.init(props(), cx);
  return v;
};

describe("space-drag", () => {
  beforeEach(() => {
    reset();
    fake.props = undefined;
    fake.shared["bakers.side.spaces"] = true; // the Spaces list is folded by default
    fake.spaces = [
      space("sp1", { index: 1, name: "app" }),
      space("sp2", { index: 2, name: "api", active: false }),
      space("sp3", { index: 3, name: "docs", active: false }),
      space("sp4", { index: 4, name: "web", active: false }),
    ];
  });

  // Rows 34 px high, 1 px apart, from y 200.
  const Y = { sp1: 200, sp2: 235, sp3: 270, sp4: 305 };
  const at = (id, dy) => ({
    button: "left",
    click_count: 1,
    modifiers: {},
    position: { x: 60, y: Y[id] + dy },
    local_position: { x: 50, y: dy },
    bounds: { x: 8, y: Y[id], width: 244, height: 34 },
  });
  const row = (el, id) => byId(el, `space-${id}`);
  const cx = () => ({ ...fakeCx(), stop_propagation() {} });
  const press = (el, id, dy = 10) => row(el, id)._h.on_mouse_down(at(id, dy), cx());
  const move = (el, id, dy) => row(el, id)._h.on_mouse_move(at(id, dy), cx());
  const release = (el, id, dy) => byId(el, "spaces")._h.on_mouse_up(at(id, dy), cx());
  const render = () => make(SideView, fakeCx()).render(fakeCx());

  // The drag lives at module level in side.js: a test that ends mid-drag must not leak it into the next test or file.
  afterEach(() => byId(render(), "spaces")._h.on_hover(false, cx()));

  test("drag a workspace down: the line shows below the row under the pointer, release moves it there once", () => {
    let el = render();
    press(el, "sp1");
    move(el, "sp1", 16);
    move(el, "sp3", 25);
    el = render();
    const line = byId(row(el, "sp3"), "space-drop-line");
    assert.ok(line, "the line is on sp3");
    assert.ok(line._a.bottom !== undefined && line._a.top === undefined, "below it");
    assert.equal(byId(el, "space-drop-line"), line, "one line only");
    assert.ok(row(el, "sp1")._a.opacity < 1, "the dragged row is dimmed");
    release(el, "sp3", 25);
    assert.deepEqual(log.run, [["space.move", { id: "sp1", index: 3 }]]);
    assert.equal(byId(render(), "space-drop-line"), null, "the line goes after the drop");
  });

  test("drag a workspace up: above the row under the pointer", () => {
    let el = render();
    press(el, "sp4");
    move(el, "sp4", 4);
    move(el, "sp2", 8);
    el = render();
    assert.ok(byId(row(el, "sp2"), "space-drop-line")._a.top !== undefined, "above sp2");
    release(el, "sp2", 8);
    assert.deepEqual(log.run, [["space.move", { id: "sp4", index: 2 }]]);
  });

  test("a press that moves less than 4 px is a click: the workspace is shown, nothing moves", () => {
    const el = render();
    press(el, "sp2", 10);
    move(el, "sp2", 13);
    assert.equal(byId(render(), "space-drop-line"), null);
    row(el, "sp2")._h.on_click({}, cx());
    release(el, "sp2", 13);
    assert.deepEqual(
      log.run.map((r) => r[0]),
      ["space.select", "layout.select"],
    );
  });

  test("a drag back to its own place moves nothing and does not select the workspace", () => {
    const el = render();
    press(el, "sp2");
    move(el, "sp2", 30);
    move(el, "sp1", 30);
    assert.equal(byId(render(), "space-drop-line"), null, "below sp1 is where sp2 already is");
    row(el, "sp2")._h.on_click({}, cx());
    release(el, "sp1", 30);
    assert.deepEqual(log.run, []);
  });

  test("leaving the list, another button, or a press elsewhere cancels the drag", () => {
    let el = render();
    press(el, "sp1");
    move(el, "sp1", 16);
    move(el, "sp3", 25);
    byId(el, "spaces")._h.on_hover(false, cx());
    el = render();
    assert.equal(byId(el, "space-drop-line"), null);
    assert.equal(row(el, "sp1")._a.opacity, undefined);
    release(el, "sp3", 25);
    move(el, "sp3", 25);
    assert.equal(
      byId(render(), "space-drop-line"),
      null,
      "moving over it again with no press starts nothing",
    );

    press(el, "sp1");
    move(el, "sp1", 16);
    move(el, "sp3", 25);
    row(el, "sp3")._h.on_mouse_down_right(at("sp3", 25), cx());
    assert.equal(log.overlays.length, 0, "the right press only cancels; no menu during a drag");
    release(el, "sp3", 25);

    press(el, "sp1");
    move(el, "sp1", 16);
    move(el, "sp3", 25);
    byId(el, "spaces")._h.on_mouse_down_out(at("sp3", 25), cx());
    release(el, "sp3", 25);
    assert.deepEqual(log.run, []);
  });

  test("a release between rows ends the press; a drag released there drops at the last place shown", () => {
    let el = render();
    press(el, "sp1");
    byId(el, "spaces")._h.on_mouse_up(at("sp1", 34.5), cx());
    move(el, "sp1", 16);
    move(el, "sp3", 25);
    assert.equal(byId(render(), "space-drop-line"), null, "no drag without a press");
    el = render();
    press(el, "sp1");
    move(el, "sp1", 16);
    move(el, "sp3", 25);
    byId(el, "spaces")._h.on_mouse_up(at("sp3", 34.5), cx());
    assert.deepEqual(log.run, [["space.move", { id: "sp1", index: 3 }]]);
  });

  test("the right-click menu and a click still work with no drag", () => {
    const el = render();
    row(el, "sp3")._h.on_mouse_down_right(at("sp3", 10), cx());
    assert.equal(log.overlays.length, 1, "the workspace menu opens");
    row(el, "sp3")._h.on_click({}, cx());
    assert.deepEqual(log.run.at(-2), ["space.select", { id: "sp3" }]);
  });

  test("the floating sidebar drags the same way", () => {
    fake.props = { view: "side", peek: true, overlay: "o9" };
    let el = render();
    press(el, "sp1");
    move(el, "sp1", 16);
    move(el, "sp2", 25);
    el = render();
    assert.ok(byId(row(el, "sp2"), "space-drop-line"));
    release(el, "sp2", 25);
    assert.deepEqual(log.run, [["space.move", { id: "sp1", index: 2 }]]);
  });

  test("the tab drag and the workspace drag do not mix", async () => {
    const { TopView } = await import("../../../mods/bakers/shell/view/top.js");
    fake.spaces[0].tabs = [
      { id: "t1", index: 1, name: "1", active: true, status: null },
      { id: "t2", index: 2, name: "2", active: false, status: null },
    ];
    fake.layout = {
      id: "root",
      children: [
        { id: "sidebar", hidden: false },
        { id: "screen", active: "chat" },
      ],
    };
    const el = render();
    press(el, "sp1");
    move(el, "sp1", 16);
    move(el, "sp3", 25);
    const bar = make(TopView, fakeCx()).render(fakeCx());
    assert.equal(byId(bar, "drop-line"), null, "no line in the top bar");
    byId(bar, "tabs")._h.on_mouse_up({ position: { x: 0, y: 0 } }, cx());
    assert.deepEqual(
      log.run,
      [],
      "a release on the tab bar does not drop the workspace or move a tab",
    );
  });
});

describe("edge", () => {
  test("the pointer at the left edge floats the sidebar over the content; leaving closes it", () => {
    reset();
    fake.shared["bakery.sidebar"] = false;
    peekAtEdge({ position: { x: 40, y: 100 } });
    assert.equal(log.overlays.length, 0, "not at the edge");
    peekAtEdge({ position: { x: 2, y: 100 } });
    const o = log.overlays.at(-1);
    assert.equal(o.kind, "window", "a popup ignores the height");
    assert.equal(o.frame, "none");
    assert.deepEqual(o.props, { view: "shell.side", peek: true });
    assert.equal(
      sidebarShown(),
      false,
      "the layout's sidebar stays hidden: the content does not move",
    );
    assert.equal(log.run.length, 0);
    peekAtEdge({ position: { x: 1, y: 100 } });
    assert.equal(log.overlays.length, 1, "one panel at a time");
    endPeek();
    assert.deepEqual(log.closed, ["o1"]);
    peekAtEdge({ position: { x: 0, y: 5 } });
    assert.equal(log.overlays.length, 2, "opens again after it closed");
  });

  test("a panel closed by Esc or a click beside it can open again", () => {
    reset();
    fake.shared["bakery.sidebar"] = false;
    peekAtEdge({ position: { x: 0, y: 5 } });
    peekClosed("o1"); // the panel's close(): Herdr closed it
    peekAtEdge({ position: { x: 0, y: 5 } });
    assert.equal(log.overlays.length, 2);
  });

  test("with the sidebar kept open there is no panel; the button closes a panel", () => {
    reset();
    fake.shared["bakery.sidebar"] = true;
    peekAtEdge({ position: { x: 0, y: 5 } });
    assert.equal(log.overlays.length, 0);
    fake.shared["bakery.sidebar"] = false;
    peekAtEdge({ position: { x: 0, y: 5 } });
    toggleSidebar();
    assert.deepEqual(log.closed, ["o1"]);
    assert.equal(sidebarShown(), true);
  });

  test("the panel's side view closes itself when the pointer leaves it", async () => {
    reset();
    fake.shared["bakery.sidebar"] = false;
    fake.props = { view: "side", peek: true, overlay: "o9" };
    const v = make(SideView, fakeCx());
    const el = v.render(fakeCx());
    assert.ok(el._h.on_hover, "watches the pointer");
    el._h.on_hover(false);
    assert.deepEqual(log.closed, ["o9"]);
    fake.props = undefined;
  });

  test("the panel is as tall as the window, less a gap above and below", () => {
    reset();
    fake.shared["bakery.sidebar"] = false;
    noteWindowHeight({ width: 900, height: 820 });
    peekAtEdge({ position: { x: 0, y: 5 } });
    assert.equal(log.overlays.at(-1).height, 820 - 16);
  });

  test("the panel slides in: first drawn left of its spot, then moved to it with a spring", async () => {
    reset();
    fake.shared["bakery.sidebar"] = false;
    fake.props = { view: "side", peek: true, overlay: "o9" };
    const cx = fakeCx();
    const v = make(SideView, cx);
    const first = v.render(cx);
    assert.ok(first._a.left < 0, "starts out of view");
    cx.timers
      .filter((x) => x.once)
      .forEach((x) => {
        x.f(cx);
      });
    const next = v.render(cx);
    assert.equal(next._a.left, 0);
    assert.ok(next._a.spring);
    fake.props = undefined;
  });

  test("the sidebar button is on the same spot in the panel as in the docked sidebar", async () => {
    const { lightsRoom } = await import("../../../mods/bakers/shell/view/top.js");
    const spot = (peek) => {
      reset();
      fake.shared["bakery.sidebar"] = !peek;
      fake.props = peek ? { view: "side", peek: true, overlay: "o9" } : { view: "side" };
      const el = make(SideView, fakeCx()).render(fakeCx());
      const header = el.kids.find((k) => byId(k, "side-toggle"));
      // The panel is drawn at (PEEK_GAP, PEEK_GAP) with a 1 px border; the sidebar at (0, 0).
      const at = peek ? 8 + 1 : 0;
      return { x: at + 8 + (header._a.ml ?? 0) + header._a.pl + 14, y: at + header._a.h / 2 };
    };
    const docked = spot(false),
      floating = spot(true);
    fake.props = undefined;
    assert.deepEqual(floating, docked);
    assert.deepEqual(
      docked,
      { x: lightsRoom() + 14, y: BAR_H / 2 },
      "where the top bar has it while the sidebar is hidden",
    );
  });

  test("a right-click in the panel opens the menu at the press, not at Herdr's last pointer", async () => {
    reset();
    fake.shared["bakery.sidebar"] = false;
    fake.shared["bakers.side.spaces"] = true; // the Spaces list is folded by default
    fake.spaces = [{ id: "s1", name: "one", tabs: [] }];
    fake.props = { view: "side", peek: true, overlay: "o9" };
    const el = make(SideView, fakeCx()).render(fakeCx());
    const row = byId(el, "space-s1");
    assert.ok(row, "the space row is drawn");
    row._h.on_mouse_down_right(
      { position: { x: 60, y: 150 } },
      { ...fakeCx(), stop_propagation() {} },
    );
    assert.deepEqual(log.overlays.at(-1).at, { x: 60, y: 150 });
    fake.props = undefined;
  });
});
