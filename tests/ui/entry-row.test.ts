// The row of a list whose entries have an identifier, a title and mostly a dot.
import { beforeEach, expect, test } from "bun:test";
import { click, El, findText, reset } from "../harness";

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

test("indented: the texts begin where a tile above them ends, the dot after the identifier", () => {
  const el = row({ form: "indented", dot: DOT });
  expect(el.nodes[0].calls.w).toEqual([28]);
  expect(shown(el)).toEqual(["#row-1", "S-1", "#run-dot-working", "Basket"]);
});

test("single: the dot first, then identifier and title, and the notes below in their tone", () => {
  const notes = [
    { text: "needs you", tone: "foreground" },
    { text: "No terminal", tone: "muted" },
  ];
  const el = row({ form: "single", dot: DOT, notes });
  expect(shown(el)).toEqual([
    "#row-1",
    "#run-dot-working",
    "S-1",
    "Basket",
    "needs you",
    "No terminal",
  ]);
  const tones = ["needs you", "No terminal"].map((text) => findText(el, text).calls.text_color);
  expect(tones).toEqual([["foreground"], ["muted"]]);
});

test("the row the keys are on is marked as selected", () => {
  for (const form of ["indented", "single"]) {
    const on = row({ form, on: true }).calls;
    expect([on.selected, on.bg]).toEqual([[true], ["selected"]]);
    const off = row({ form }).calls;
    expect([off.selected, off.bg]).toEqual([[false], undefined]);
  }
});
