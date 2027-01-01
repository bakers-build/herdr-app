import { beforeEach, expect, test } from "bun:test";
import { activeSpace, backend, resetMod } from "../fixtures/shop";
import {
  click,
  cx,
  env,
  find,
  findText,
  fireTimers,
  flush,
  key,
  load,
  mount,
  reset,
  texts,
  walk,
} from "../harness";

const { radius } = await import("../../mods/bakers/ui/theme.js");

const writeTools = {
  bakers_comment_publish: { id: "c9" },
  bakers_ticket_transition: {},
  bakers_ticket_update: {},
  bakers_run_cancel: {},
  bakers_ticket_create: { identifier: "SHOP-70", state: "qualification" },
};

beforeEach(() => {
  reset();
  resetMod();
});

async function open(props: any, extra: Record<string, unknown> = {}) {
  activeSpace();
  backend({ ...writeTools, ...extra });
  const Bakers = await load("bakers/main.js");
  const copy = mount(Bakers, { overlay: "overlay-7", ...props });
  await flush();
  env.calls.length = 0;
  return copy;
}

const closed = () => env.calls.some((c) => c.fn === "closeOverlay" && c.args[0] === "overlay-7");

test("a menu runs its item's action and closes", async () => {
  const copy = await open({
    view: "menu",
    items: [
      { label: "Refresh", action: ["ticket.refresh"] },
      { label: "My runs", action: ["ticket.filter", { myRuns: true }] },
    ],
  });
  click(find(copy.render(), "pick-1"));
  await flush();
  expect(env.shared["bakers.filter"]).toMatchObject({ myRuns: true, state: "open" });
  expect(closed()).toBe(true);
});

test("a disabled menu item does nothing", async () => {
  const copy = await open({
    view: "menu",
    items: [{ label: "Mine", action: ["view", "mine"], disabled: true }],
  });
  expect(find(copy.render(), "pick-0").calls.on_click).toBeUndefined();
});

test("a menu item whose action is not registered closes the menu and does nothing", async () => {
  const copy = await open({
    view: "menu",
    items: [{ label: "Mystery", action: ["no.such.action", "x"] }],
  });
  click(find(copy.render(), "pick-0"));
  await flush();
  expect(closed()).toBe(true);
  expect(env.calls.filter((c) => c.fn !== "closeOverlay")).toEqual([]);
});

test("a registry reset and refilled by registerAll() still runs a registered menu action", async () => {
  // Bun caches main.js, so it is not loaded fresh here: the registry is emptied so nothing from
  // the harness or an earlier test is left, and registerAll() fills it again.
  const registry = await import("../../mods/bakers/core/registry.js");
  const Bakers = await load("bakers/main.js");
  const main = await import("../../mods/bakers/main.js");
  registry._resetForTests();
  main.registerAll();
  activeSpace();
  backend(writeTools);
  const copy = mount(Bakers, {
    overlay: "overlay-7",
    view: "menu",
    items: [{ label: "Mine", action: ["ticket.filter", { mine: true }] }],
  });
  await flush();
  env.calls.length = 0;
  click(find(copy.render(), "pick-0"));
  await flush();
  expect(env.shared["bakers.filter"]).toMatchObject({ mine: true });
  expect(closed()).toBe(true);
});

test("openMenu opens exactly the menu popup, at the given point when there is one", async () => {
  await open({ view: "none" });
  const { openMenu }: any = await import("../../mods/bakers/ui/components/menu.js");
  const items = [{ label: "Refresh", action: ["ticket.refresh"] }];
  env.calls.length = 0;
  openMenu(items, { footer: "via API", footerApi: true });
  openMenu(items, { footer: "via API", footerApi: true, at: { x: 5, y: 6 } });
  const specs = env.calls.filter((c) => c.fn === "openOverlay").map((c: any) => c.args[0]);
  const base = {
    mod: "bakers",
    props: { view: "menu", items, footer: "via API", footerApi: true },
    kind: "popup",
    width: 220,
  };
  expect(specs[0]).toEqual(base);
  expect(specs[1]).toEqual({ ...base, at: { x: 5, y: 6 } });
});

// HERDRAPP-21: init's focus comes before the first frame and can land on nothing; the first layout
// takes the keyboard so Esc reaches the menu, not the pane behind.
test("a menu takes the keyboard on its first layout; a resize leaves it; Esc closes", async () => {
  const copy = await open({
    view: "menu",
    items: [{ label: "Refresh", action: ["ticket.refresh"] }],
  });
  copy.inner.handle.focused = false;
  const size = find(copy.render(), "picker").calls.on_size_change[0];
  size({ width: 220, height: 40 }, cx());
  expect(copy.inner.handle.focused).toBe(true);
  copy.inner.handle.focused = false;
  size({ width: 220, height: 60 }, cx());
  expect(copy.inner.handle.focused).toBe(false);
  key(copy.render(), "escape");
  expect(closed()).toBe(true);
});

// HERDRAPP-29: after a Herdr start or after R, init's and the first layout's claims both come before
// the popup holds the keyboard, and Esc went to the Tickets list. A late claim takes it, as the
// palette's does.
function missEarlyClaims(copy: any) {
  copy.inner.handle.focused = false;
  find(copy.render(), "picker").calls.on_size_change[0]({ width: 220, height: 40 }, cx());
  copy.inner.handle.focused = false;
}

test("a menu takes the keyboard at its late claim when the early ones missed; Esc closes", async () => {
  const copy = await open({
    view: "menu",
    items: [{ label: "Refresh", action: ["ticket.refresh"] }],
  });
  missEarlyClaims(copy);
  fireTimers();
  expect(copy.inner.handle.focused).toBe(true);
  key(copy.render(), "escape");
  expect(closed()).toBe(true);
});

test("a closed menu's late claim takes nothing", async () => {
  const copy = await open({
    view: "menu",
    items: [{ label: "Refresh", action: ["ticket.refresh"] }],
  });
  missEarlyClaims(copy);
  key(copy.render(), "escape");
  fireTimers();
  expect(copy.inner.handle.focused).toBe(false);
});

test("after a press inside the menu, its late claim leaves the keyboard where the press put it", async () => {
  const copy = await open({
    view: "menu",
    items: [{ label: "Refresh", action: ["ticket.refresh"] }],
  });
  missEarlyClaims(copy);
  const c = cx();
  find(copy.render(), "picker").calls["on_mouse_down:left"][1]({}, c);
  // The press goes on to the row under it, so a row's click still chooses.
  expect(c.stopped).toBeFalsy();
  fireTimers();
  expect(copy.inner.handle.focused).toBe(false);
});

// HERDRAPP-56: the list follows the keyboard. Headings are rows of the scroll area but not choosable.
const GROUPED = [
  { label: "One", heading: true, disabled: true },
  { label: "a", action: ["ticket.refresh"] },
  { label: "b", action: ["ticket.refresh"] },
  { label: "Two", heading: true, disabled: true },
  { label: "c", action: ["ticket.refresh"] },
];

/** The grouped menu, and the child indexes its scroll area is asked to show. */
async function openGrouped() {
  const copy = await open({ view: "menu", items: GROUPED });
  const shown: number[] = [];
  copy.inner.scroll.scroll_to_item = (i: number) => shown.push(i);
  return { copy, shown };
}

test("Down scrolls to the selected row, headings counted, wrap-around included", async () => {
  const { copy, shown } = await openGrouped();
  for (let i = 0; i < 3; i++) key(copy.render(), "down");
  expect(shown).toEqual([2, 4, 1]);
});

test("Up from the first row scrolls to the last", async () => {
  const { copy, shown } = await openGrouped();
  key(copy.render(), "up");
  expect(shown).toEqual([4]);
});

test("Enter scrolls to the selected row before it chooses it", async () => {
  const { copy, shown } = await openGrouped();
  let closedFirst: boolean | null = null;
  copy.inner.scroll.scroll_to_item = (i: number) => {
    shown.push(i);
    closedFirst = closed();
  };
  key(copy.render(), "enter");
  expect(shown).toEqual([1]);
  expect(closedFirst as boolean | null).toBe(false);
  expect(closed()).toBe(true);
});

test("Esc scrolls nothing", async () => {
  const { copy, shown } = await openGrouped();
  key(copy.render(), "escape");
  expect(shown).toEqual([]);
});

// HERDRAPP-56: a bar beside the rows shows that the list goes on, without scrolling first.
test("the rows sit beside an always drawn scrollbar of the same name", async () => {
  const copy = await open({ view: "menu", items: GROUPED });
  let box: any;
  walk(copy.render(), (n) => {
    if (n.nodes.some((c: any) => c?.kind === "Scrollbar")) box = n;
  });
  expect(box?.calls.relative).toBeDefined();
  const [rows, bar] = box.nodes;
  expect(rows.calls.id).toEqual(["rows"]);
  expect(bar.arg).toBe("rows");
  expect(bar.calls.mode).toEqual(["always"]);
  expect(bar.calls.absolute).toBeDefined();
  expect(bar.calls.inset_0).toBeDefined();
});

test("the rows make room for the bar only while some are hidden", async () => {
  const copy = await open({ view: "menu", items: GROUPED });
  let content = 320;
  copy.inner.scroll.content_size = () => ({ width: 212, height: content });
  copy.inner.scroll.viewport_size = () => ({ width: 212, height: 320 });
  const measure = (height: number) => {
    const c = cx();
    content = height;
    find(copy.render(), "rows").calls.on_size_change[0]({ width: 212, height: 320 }, c);
    return c.notified;
  };
  const room = () => find(copy.render(), "rows").calls.pr;
  expect(measure(320)).toBe(0);
  expect(room()).toBeUndefined();
  expect(measure(900)).toBe(1);
  expect(room()).toEqual([12]);
  expect(measure(900)).toBe(0); // unchanged: no further frame
  expect(measure(320)).toBe(1);
  expect(room()).toBeUndefined();
});

test("the menu fills its frame: as wide as its props say, else 220, without the border", async () => {
  const items = [{ label: "/work/a/long/path", action: ["ticket.refresh"] }];
  const wide = await open({ view: "menu", items, width: 420 });
  expect(find(wide.render(), "picker").calls.w).toEqual([418]);
  const usual = await open({ view: "menu", items });
  expect(find(usual.render(), "picker").calls.w).toEqual([218]);
});

// HERDRAPP-75: what the Actions dropdown needs of a menu.
const REASONED = [
  { label: "A", action: ["ticket.filter", { mine: true }] },
  { label: "B", action: ["ticket.filter", { mine: true }], reason: "No active run" },
  { label: "C", action: ["ticket.filter", { myRuns: true }], danger: true, keys: "X" },
];

test("an item with a reason is off, says it, and the arrows skip it", async () => {
  const copy = await open({ view: "menu", items: REASONED });
  expect(texts(find(copy.render(), "pick-1"))).toEqual(["B", "No active run"]);
  expect(find(copy.render(), "pick-1").calls.on_click).toBeUndefined();
  key(copy.render(), "down");
  key(copy.render(), "enter");
  await flush();
  expect(env.shared["bakers.filter"]).toMatchObject({ myRuns: true });
});

test("an item without a reason (null) stays on", async () => {
  const copy = await open({ view: "menu", items: [{ ...REASONED[0], reason: null }] });
  expect(find(copy.render(), "pick-0").calls.on_click).toBeDefined();
});

test("a red item draws its label in the error color", async () => {
  const { ownColors } = await import("../../mods/bakers/ui/tokens.js");
  env.theme = { background: "#fffdf8" };
  const copy = await open({ view: "menu", items: REASONED });
  expect(findText(copy.render(), "C").calls.text_color).toEqual([ownColors.light.danger]);
  expect(findText(copy.render(), "A").calls.text_color).toBeUndefined();
});

test("an item's key stands on the right, in the mono font", async () => {
  const copy = await open({ view: "menu", items: REASONED });
  const row = find(copy.render(), "pick-2");
  expect(texts(row)).toEqual(["C", "X"]);
  expect(findText(row, "X").calls.font_family).toEqual(["Spline Sans Mono"]);
});

test("a tall menu's rows are 30 px and its separator is a line of its own", async () => {
  const items = [REASONED[0], { ...REASONED[2], separator: true }];
  const copy = await open({ view: "menu", tall: true, items });
  expect(find(copy.render(), "pick-0").calls.min_h).toEqual([30]);
  const low = await open({ view: "menu", items });
  expect(find(low.render(), "pick-0").calls.min_h).toBeUndefined();
});

test("a key is not bolder than its row", async () => {
  const copy = await open({ view: "menu", items: REASONED });
  expect(findText(copy.render(), "X").calls.font_weight).toEqual([400]);
});

test("a popup's corners are as round as its frame", async () => {
  const copy = await open({ view: "menu", items: REASONED });
  expect(find(copy.render(), "picker").calls.rounded).toEqual([radius.sm]);
});
