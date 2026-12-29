// ui/form/inputs: the fields of a form that are pressed, not typed.
import { beforeEach, expect, test } from "bun:test";
import { click, find, reset, texts } from "../harness";

const { FormState }: any = await import("../../mods/bakers/form/state.js");
const { field, FormInputs }: any = await import("../../mods/bakers/ui/form/inputs.js");

beforeEach(() => reset());

const TAGS = {
  name: "tags",
  type: "multi",
  heading: "Tags",
  options: ["agent:a", "agent:b", "runtime:x"],
};
/** A form of one field, and how to press an option of it. */
function form(f: any) {
  const state = new FormState({ fields: [f] });
  const inputs = new FormInputs({ fields: [f] }, state);
  const draw = () => field(f, inputs);
  return { state, draw, press: (o: string) => click(find(draw(), `${f.name}-${o}`)) };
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

test("multi and choice draw their heading, the options and the note", () => {
  const options = ["one", "two"];
  for (const type of ["multi", "choice"])
    expect(
      texts(form({ name: "n", type, heading: "Pick", options, note: "Only a hint" }).draw()),
    ).toEqual(["PICK", "one", "two", "Only a hint"]);
});

test("a checkbox and an input draw their note below", () => {
  const note = "Only a hint";
  expect(texts(form({ name: "n", type: "checkbox", label: "Own box", note }).draw())).toEqual([
    "Own box",
    note,
  ]);
  expect(texts(form({ name: "n", type: "input", note }).draw())).toEqual([note]);
});
