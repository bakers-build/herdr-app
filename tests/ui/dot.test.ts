import { beforeEach, expect, test } from "bun:test";
import { env, reset, walk } from "../harness";

const { runDot } = await import("../../mods/bakers/ui/components/dot.js");
const { ownColors } = await import("../../mods/bakers/ui/tokens.js");

beforeEach(reset);

const sizes = (el: any) => {
  const out: unknown[] = [];
  walk(el, (n) => n.calls.size && out.push(n.calls.size[0]));
  return out;
};
const fills = (el: any) => {
  const out: unknown[] = [];
  walk(el, (n) => n.calls.bg && out.push(n.calls.bg[0]));
  return out;
};

test("a running dot is 8 px, in a box of 20 x 16, and from it a ring grows to 16 px and fades", () => {
  env.theme = { background: "#fffdf8" };
  const el: any = runDot("running");
  expect([el.calls.w, el.calls.h]).toEqual([[20], [16]]);
  expect(sizes(el)).toEqual([8, 8]);
  const ring: any[] = [];
  walk(el, (n) => n.all.loop && ring.push(...n.all.loop));
  // there and back takes two of the board's seconds
  expect(ring).toEqual([
    ["width", { from: 8, to: 16, period: 2000 }],
    ["height", { from: 8, to: 16, period: 2000 }],
    ["opacity", { from: 0.5, to: 0, period: 2000 }],
  ]);
  expect(new Set(fills(el))).toEqual(new Set([ownColors.light.run_running]));
});

test("a dot that needs you is 10 px and has no ring, in the shown theme's red", () => {
  env.theme = { background: "#17120b" };
  const el: any = runDot("attention", { title: "Asked a question" });
  expect(sizes(el)).toEqual([10]);
  walk(el, (n) => expect(n.all.loop).toBeUndefined());
  expect(fills(el)).toEqual([ownColors.dark.run_attention]);
  expect(el.calls.tooltip).toEqual(["Asked a question"]);
});
