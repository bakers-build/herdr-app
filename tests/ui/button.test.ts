// ui/components/button: what is off looks half as strong, over what is behind it.
import { beforeEach, expect, test } from "bun:test";
import { env, reset } from "../harness";

const { button } = await import("../../mods/bakers/ui/components/button.js");

beforeEach(() => {
  reset();
  env.theme = {
    background: "#fffdf8",
    surface: "#fffdf8",
    foreground: "#2b2116",
    border: "#e0d6c4",
    solid: "#2b2116",
    solid_foreground: "#ffffff",
  };
});

const colors = (el: any) => [el.calls.bg, el.calls.text_color, el.calls.border_color];

test("a solid button that is off is one pale field: the ground does not shine through its text", () => {
  const el: any = button("go", "Start", () => {}, { primary: true, disabled: true, reason: "No" });
  expect(colors(el)).toEqual([["#958f87"], ["#fffefc"], undefined]);
  expect(el.calls.opacity).toBeUndefined();
  expect([el.calls.disabled, el.calls.tooltip, el.calls.on_click]).toEqual([
    [true],
    ["No"],
    undefined,
  ]);
});

test("a plain button that is off has a pale text and border", () => {
  const el: any = button("go", "Start", () => {}, { disabled: true });
  expect(colors(el)).toEqual([["#fffdf8"], ["#958f87"], ["#f0eade"]]);
});

test("a button that is on has its own colors", () => {
  const el: any = button("go", "Start", () => {}, { primary: true });
  expect(colors(el)).toEqual([["#2b2116"], ["#ffffff"], undefined]);
});
