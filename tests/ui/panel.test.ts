// A view's own block: with a handle it takes the keyboard on a press and hears its keys, without one it
// takes part in nothing.
import { beforeEach, expect, test } from "bun:test";
import { cx, reset } from "../harness";

const { panel }: any = await import("../../mods/bakers/ui/components/panel.js");

beforeEach(() => reset());

test("a press puts the keyboard in the panel, and its keys are handed on", () => {
  const did: unknown[] = [];
  const focus = { focus: () => did.push("focus") };
  const el = panel("p", {
    focus,
    onKey: (e: any, c: any) => did.push([e.keystroke, c]),
    children: [],
  });
  expect(el.calls.track_focus).toEqual([focus]);
  el.calls["on_mouse_down:left"][1]({}, cx());
  expect(did).toEqual(["focus"]);
  const c = cx();
  el.calls.on_key_down[0]({ keystroke: "r" }, c);
  expect(did[1]).toEqual(["r", c]);
});

test("a panel without a handle has no handlers", () => {
  const { calls } = panel("p", { children: [] });
  expect(calls.track_focus).toBeUndefined();
  expect(calls.on_key_down).toBeUndefined();
  expect(calls["on_mouse_down:left"]).toBeUndefined();
});
