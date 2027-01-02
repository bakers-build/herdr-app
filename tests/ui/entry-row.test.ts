// The row of a list whose entries have an identifier, a title and mostly a dot.
import { beforeEach, expect, test } from "bun:test";
import { click, El, reset } from "../harness";

const { entryRow }: any = await import("../../mods/bakers/ui/components/entry-row.js");

beforeEach(() => reset());

/** What a row shows, in order: its texts, and its elements that have a name. */
function shown(row: any): unknown[] {
  if (!(row instanceof El)) return [row];
  return [...(row.calls.id ? [`#${row.calls.id[0]}`] : []), ...row.nodes.flatMap(shown)];
}
const row = (o: any) => entryRow("row-1", { name: "S-1", title: "Basket", press: () => {}, ...o });
const DOT = { state: "working", title: "Working" };

test("wide: the identifier, the dot beside it, the title, and last what the list adds", () => {
  const el = row({ form: "wide", dot: DOT, after: ["bar", "3 of 4"] });
  expect(shown(el)).toEqual(["#row-1", "S-1", "#run-dot-working", "Basket", "bar", "3 of 4"]);
});

test("a row without a dot draws none", () => {
  expect(shown(row({ form: "wide" }))).toEqual(["#row-1", "S-1", "Basket"]);
  expect(shown(row({ form: "wide", dot: null }))).toEqual(["#row-1", "S-1", "Basket"]);
});

test("a click presses the row once", () => {
  let pressed = 0;
  click(row({ form: "wide", press: () => pressed++ }));
  expect(pressed).toBe(1);
});
