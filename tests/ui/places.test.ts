// ui/places: where a line of a list stands in the window, known without the pointer.
import { beforeEach, expect, test } from "bun:test";
import { env, reset } from "../harness";

const { Places }: any = await import("../../mods/bakers/ui/places.js");
beforeEach(reset);

const scroll = (y = 0) => ({ offset: () => ({ x: 0, y }) });
/** A heading of 32, a row of 60, the rule, a row of 80; 4 between them; the list at 100/200, 300 wide. */
function list() {
  const p = new Places();
  p.keys = ["group", "a", null, "b"];
  p.stands({ x: 100, y: 200, width: 300, height: 500 });
  for (const [key, height] of [
    ["group", 32],
    ["a", 60],
    ["b", 80],
  ] as const)
    p.measured(key, height);
  return p;
}

test("below a line, with what stands above it and how far the list has scrolled", () => {
  expect(list().below("a", 4, scroll())).toEqual({ right: 400, bottom: 200 + 32 + 4 + 60 });
  expect(list().below("b", 4, scroll(50))).toEqual({
    right: 400,
    bottom: 200 + 32 + 4 + 60 + 4 + 1 + 4 + 80 - 50,
  });
});

test("gaps, rules and scrolling grow with the zoom, measured sizes have it already", () => {
  env.zoom = 2;
  expect(list().below("b", 4, scroll(10)).bottom).toBe(200 + 32 + 8 + 60 + 8 + 2 + 8 + 80 - 20);
});

test("unknown while the list's place or a line's size is, or after another zoom", () => {
  const p = list();
  expect(p.below("gone", 4, scroll())).toBeNull();
  p.keys = ["group", "new", "a"];
  expect(p.below("a", 4, scroll())).toBeNull();
  const q = list();
  env.zoom = 1.5;
  expect(q.below("a", 4, scroll())).toBeNull();
  expect(new Places().below("a", 4, scroll())).toBeNull();
});
