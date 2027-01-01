// ui/form/inputs: the fields of a form that are pressed, not typed.
import { beforeEach, expect, test } from "bun:test";
import { click, cx, find, reset, texts } from "../harness";

const { FormState }: any = await import("../../mods/bakers/form/state.js");
const { field, FormInputs }: any = await import("../../mods/bakers/ui/form/inputs.js");

beforeEach(() => reset());

const TAGS = {
  name: "tags",
  type: "multi",
  label: "Tags",
  options: ["agent:a", "agent:b", "runtime:x"],
};
/** A form of one field, and how to press an option of it. */
function form(f: any) {
  const state = new FormState({ fields: [f] });
  const inputs = new FormInputs({ fields: [f] }, state);
  const draw = () => field(f, inputs);
  return { state, inputs, draw, press: (o: string) => click(find(draw(), `${f.name}-${o}`)) };
}

test("an untouched multi field's value is an empty list", () => {
  expect(form(TAGS).state.values.tags).toEqual([]);
  expect(form({ ...TAGS, value: ["agent:a"] }).state.values.tags).toEqual(["agent:a"]);
});

test("multi: a press chooses an option, a second one takes it back", () => {
  const { state, press } = form(TAGS);
  press("agent:a");
  press("agent:b");
  expect(state.values.tags).toEqual(["agent:a", "agent:b"]);
  expect(state.dirty).toBe(true);
  press("agent:a");
  expect(state.values.tags).toEqual(["agent:b"]);
});

test("multi: options with the same `one` exclude each other", () => {
  const { state, press } = form({ ...TAGS, one: (o: string) => o.split(":")[0] });
  for (const o of ["agent:a", "runtime:x", "agent:b"]) press(o);
  expect(state.values.tags).toEqual(["runtime:x", "agent:b"]);
  press("agent:b");
  expect(state.values.tags).toEqual(["runtime:x"]);
});

test("multi: the field's own default list is never changed", () => {
  const value = ["agent:a"];
  form({ ...TAGS, value }).press("agent:b");
  expect(value).toEqual(["agent:a"]);
});

test("multi draws its label, the options and the note", () => {
  const options = ["one", "two"];
  expect(
    texts(form({ name: "n", type: "multi", label: "Pick", options, note: "Only a hint" }).draw()),
  ).toEqual(["Pick", "one", "two", "Only a hint"]);
});

const PICK = {
  name: "n",
  type: "choice",
  label: "Pick",
  options: ["one", "two", "six"],
  value: "two",
};

test("a choice shows what is chosen; a press lists the options, one on an option takes it", () => {
  const { state, draw, press, inputs } = form(PICK);
  expect(texts(draw())).toEqual(["Pick", "two"]);
  press("select");
  expect(texts(draw())).toEqual(["Pick", "two", "one", "two", "six"]);
  expect(find(draw(), "n-two").calls.bg).toEqual(["selected"]);
  press("six");
  expect(state.values.n).toBe("six");
  expect(texts(draw())).toEqual(["Pick", "six"]);
  expect(inputs.list).toBe(null);
});

test("a choice by keys: Up and Down go round, Enter takes, Esc stays the dialog's", () => {
  const { state, press, inputs } = form(PICK);
  const keys = (...all: string[]) => all.map((k) => inputs.onKey(k));
  expect(keys("down", "enter", "escape")).toEqual([false, false, false]); // the dialog's own
  press("select");
  expect(keys("down", "down", "enter")).toEqual([true, true, true]);
  expect(state.values.n).toBe("one");
  expect(keys("enter")).toEqual([false]);
  press("select");
  expect(keys("up", "escape")).toEqual([true, false]);
  expect(state.values.n).toBe("one");
});

test("a press beside an open list closes it, and one on its field too", () => {
  const { draw, press, inputs } = form(PICK);
  press("select");
  find(draw(), "n-list").calls.on_mouse_down_out[0]({}, cx());
  expect(inputs.list).toBe(null);
  // on the field the same press first closes the list, then is its click
  press("select");
  const list = find(draw(), "n-list");
  const field = find(draw(), "n-select");
  list.calls.on_mouse_down_out[0]({}, cx());
  field.calls["on_mouse_down:left"][1]({}, cx());
  click(field);
  expect(inputs.list).toBe(null);
  press("select");
  expect(inputs.list).not.toBe(null);
});

test("an error stands below a choice as below a text", () => {
  const { state, draw } = form(PICK);
  state.errors.n = "Choose one.";
  expect(texts(draw())).toEqual(["Pick", "two", "Choose one."]);
});

test("a checkbox and an input draw their note below", () => {
  const note = "Only a hint";
  expect(texts(form({ name: "n", type: "checkbox", label: "Own box", note }).draw())).toEqual([
    "Own box",
    note,
  ]);
  expect(texts(form({ name: "n", type: "input", note }).draw())).toEqual([note]);
});
