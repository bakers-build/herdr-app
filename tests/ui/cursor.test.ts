// ui/cursor: which line of a list the keyboard is on.
import { expect, test } from "bun:test";

const { Cursor }: any = await import("../../mods/bakers/ui/cursor.js");
const lines = (...keys: string[]) => keys.map((key) => ({ key, kind: "row" }));

test("from nothing any arrow takes the first line; at the ends it stays", () => {
  const c = new Cursor();
  const all = lines("a", "b", "c");
  expect(c.line(all)).toBeNull();
  c.move(all, -1);
  expect(c.at).toBe("a");
  c.move(all, -1);
  expect(c.at).toBe("a");
  c.move(all, 1);
  c.move(all, 1);
  c.move(all, 1);
  expect(c.line(all)).toEqual({ key: "c", kind: "row" });
});

test("once its line is gone it is on none, and the next arrow takes the first", () => {
  const c = new Cursor();
  c.move(lines("a", "b"), 1);
  c.move(lines("a", "b"), 1);
  expect(c.at).toBe("b");
  expect(c.line(lines("a", "x"))).toBeNull();
  c.move(lines("a", "x"), 1);
  expect(c.at).toBe("a");
});

test("without lines it is nowhere", () => {
  const c = new Cursor();
  c.move([], 1);
  expect(c.at).toBeNull();
});
