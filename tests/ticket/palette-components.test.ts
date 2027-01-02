// The rows of the palette and what it says of its target.
import { beforeEach, expect, test } from "bun:test";
import { click, reset, texts } from "../harness";

const { paletteRow, paletteTarget }: any = await import(
  "../../mods/bakers/ticket/components/palette.js"
);

beforeEach(() => reset());

const row = (o: any) =>
  paletteRow({ key: "k", label: "Edit...", hot: false, usable: true, onChoose: () => {}, ...o });

test("a click chooses a row that can be used", () => {
  let chosen = 0;
  click(row({ onChoose: () => chosen++ }));
  expect(chosen).toBe(1);
});

test("one that cannot be used has no click and says why", () => {
  const el = row({ usable: false, reason: "Not now" });
  expect(el.calls.on_click).toBeUndefined();
  expect(texts(el)).toEqual(["Edit...", "Not now"]);
});

test("the current one says so, and the keys stand at the end", () => {
  expect(texts(row({ usable: false, current: true, keys: "E" }))).toEqual([
    "Edit...",
    "current",
    "E",
  ]);
});

test("a ticket shows identifier, title and state, and no keys", () => {
  const ticket = { id: "S-1", title: "Basket", state: "plan" };
  expect(texts(row({ label: "S-1 Basket", ticket, keys: "E" }))).toEqual(["S-1", "Basket", "plan"]);
});

test("the target: a ticket, a page of it, a page of none, and nothing", () => {
  const said = (o: any) => texts(paletteTarget({ back: false, ...o }));
  expect(said({ id: "S-1", title: "Basket", state: "plan" })).toEqual(["S-1", "Basket", "plan"]);
  expect(said({ back: true, id: "S-1", page: "Move to" })).toEqual(["‹", "S-1", "› Move to"]);
  expect(said({ back: true, page: "Go to ticket" })).toEqual(["‹", "Go to ticket"]);
  expect(said({})).toEqual(["No ticket in front"]);
});
