// A program's text in its box (ui/components/output.js): whom the wheel over it scrolls.
import { beforeEach, expect, test } from "bun:test";
import { find, reset } from "../harness";

const { output }: any = await import("../../mods/bakers/ui/components/output.js");

beforeEach(reset);

/** Whether the wheel over a box of 240 px, scrolled to `y`, is kept from what the box stands in. */
function kept(y: number, delta: number, content = 1000) {
  const scroll = {
    offset: () => ({ x: 0, y }),
    content_size: () => ({ width: 300, height: content }),
    viewport_size: () => ({ width: 300, height: 240 }),
  };
  const box = find(output("log", { title: "Log", lines: ["a"], scroll }), "log-text-box");
  let stopped = false;
  box.calls.on_scroll_wheel[0](
    { delta: { x: 0, y: delta } },
    { stop_propagation: () => (stopped = true) },
  );
  return stopped;
}

test("the wheel scrolls only the text while there is more of it that way", () => {
  expect([kept(400, 3), kept(400, -3)]).toEqual([true, true]);
  expect([kept(0, -3), kept(760, 3)]).toEqual([true, true]);
});

test("at the text's start or end, and over a short one, the wheel goes to what the box stands in", () => {
  expect([kept(0, 3), kept(760, -3), kept(759.5, -3)]).toEqual([false, false, false]);
  expect([kept(0, 3, 240), kept(0, -3, 240)]).toEqual([false, false]);
});
