// The mark of each status (ui/components/dot.js): its sizes, colors and movement.
import { beforeEach, expect, test } from "bun:test";
import { El, env, reset, walk } from "../harness";

const { runDot }: any = await import("../../mods/bakers/ui/components/dot.js");
const { ownColors }: any = await import("../../mods/bakers/ui/tokens.js");

const THEMES = { light: "#fffdf8", dark: "#17120b" } as const;
const STATES = ["blocked", "waiting", "unknown", "working", "starting", "idle"];
beforeEach(() => {
  reset();
  env.theme = { background: THEMES.light, muted: "#777777" };
});

/** What is drawn inside the box: each part's size, fill and line. */
const marks = (el: any) => {
  const out: any[] = [];
  walk(el, (n) => {
    const { size, w, h, bg, border, border_color } = n.calls;
    const fill = bg?.[0];
    const line = border ? [border[0], border_color[0]] : undefined;
    if (fill || line) out.push({ box: size ? [size[0], size[0]] : [w[0], h[0]], fill, line });
  });
  return out;
};
const loops = (el: any) => {
  const out: any[] = [];
  walk(el, (n) => n.all.loop && out.push(...n.all.loop));
  return out;
};
const own = ownColors.light;

test("blocked: a red disc of 10 px", () => {
  expect(marks(runDot("blocked"))).toEqual([{ box: [10, 10], fill: own.run_attention }]);
});

test("waiting: a yellow pause sign, two bars 3 px apart", () => {
  const el = runDot("waiting");
  const bar = { box: [3, 10], fill: own.run_waiting };
  expect(marks(el)).toEqual([bar, bar]);
  expect(el.nodes[0].calls.w).toEqual([9]);
});

test("unknown: a grey hollow ring of 10 px", () => {
  expect(marks(runDot("unknown"))).toEqual([{ box: [10, 10], line: [2, "#777777"] }]);
});

test("working: a green disc of 8 px, from which a ring grows to 16 px and fades", () => {
  const el = runDot("working");
  const disc = { box: [8, 8], fill: own.run_running };
  expect(marks(el)).toEqual([disc, disc]);
  // there and back takes two of the board's seconds
  expect(loops(el)).toEqual([
    ["width", { from: 8, to: 16, period: 2000 }],
    ["height", { from: 8, to: 16, period: 2000 }],
    ["opacity", { from: 0.5, to: 0, period: 2000 }],
  ]);
});

test("starting: three grey points of 3 px, 2 px apart", () => {
  const el = runDot("starting");
  const point = { box: [3, 3], fill: "#777777" };
  expect(marks(el)).toEqual([point, point, point]);
  expect(el.nodes[0].calls.w).toEqual([13]);
});

test("idle: a green ring of 10 px with a core of 4 px", () => {
  expect(marks(runDot("idle"))).toEqual([
    { box: [10, 10], line: [1, own.run_running] },
    { box: [4, 4], fill: own.run_running },
  ]);
});

test("every mark stands in a box of 20 x 16, only the working one moves, and it says its title", () => {
  for (const state of STATES) {
    const el = runDot(state, { title: "So it is" });
    expect([el.calls.id, el.calls.w, el.calls.h]).toEqual([[`run-dot-${state}`], [20], [16]]);
    expect(el.calls.tooltip).toEqual(["So it is"]);
    expect(el.calls.accessibility_label).toEqual(["So it is"]);
    expect(loops(el).length > 0).toBe(state === "working");
  }
});

for (const mode of ["light", "dark"] as const)
  test(`the six marks differ without color (${mode})`, () => {
    env.theme = { background: THEMES[mode], muted: "#777777" };
    const shape = (n: any): any =>
      n instanceof El
        ? [
            Object.entries(n.all).filter(
              ([k]) => !["bg", "border_color", "id", "tooltip"].includes(k),
            ),
            n.nodes.map(shape),
          ]
        : n;
    const shapes = STATES.map((state) => JSON.stringify(shape(runDot(state))));
    expect(new Set(shapes).size).toBe(6);
  });
