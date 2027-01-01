import { beforeEach, expect, test } from "bun:test";
import { click, env, find, reset, texts } from "../harness";

const { actionsButton, openActions } = await import(
  "../../mods/bakers/ui/components/actions-button.js"
);

beforeEach(reset);

const ITEMS = [{ label: "New ticket", action: ["form.open", "create"], keys: "cmd-shift-N" }];
const BOUNDS = { x: 1342, y: 48, width: 78, height: 26 };
const specs = () => env.calls.filter((c) => c.fn === "openOverlay").map((c: any) => c.args[0]);

test("a click opens the menu right-aligned below the button", () => {
  const el: any = actionsButton(() => ITEMS);
  expect(texts(el)).toEqual(["Actions"]);
  el.calls.on_window_mouse_move[0]({ bounds: BOUNDS });
  click(el);
  expect(specs()).toEqual([
    {
      mod: "bakers",
      kind: "popup",
      width: 240,
      props: { view: "menu", items: ITEMS, width: 240, tall: true },
      at: { x: 1180, y: 80 }, // as on the board: 6 px below
    },
  ]);
});

test("opened by key it stands at the same place, from any copy of the mod", () => {
  (actionsButton(() => ITEMS) as any).calls.on_window_mouse_move[0]({ bounds: BOUNDS });
  expect(openActions(ITEMS)).toBe("overlay-1");
  expect(specs()[0].at).toEqual({ x: 1180, y: 80 });
});

test("while its place is not known, or known at another zoom, Herdr chooses one", () => {
  openActions(ITEMS);
  (actionsButton(() => ITEMS) as any).calls.on_window_mouse_move[0]({ bounds: BOUNDS });
  env.zoom = 1.5;
  openActions(ITEMS);
  expect(specs().map((s: any) => "at" in s)).toEqual([false, false]);
});

test("without items there is no button, and nothing opens", () => {
  expect(actionsButton(() => [])).toBeNull();
  expect(openActions([])).toBeNull();
  expect(specs()).toEqual([]);
});

test("its items are read when it opens, not when it was drawn", () => {
  let items = ITEMS;
  const el: any = actionsButton(() => items);
  items = [{ label: "Later", action: ["x"], keys: "" }];
  click(el);
  expect(specs()[0].props.items[0].label).toBe("Later");
});

test("the button tells its name to whoever looks for it", () => {
  expect(
    find(
      actionsButton(() => ITEMS),
      "actions",
    ),
  ).toBeDefined();
});
