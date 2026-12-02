import { beforeEach, expect, test } from "bun:test";
import { env, reset } from "../harness";

const registry: any = await import("../../mods/bakers/core/registry.js");
const { openLayout, openRoute, viewOf } = await import("../../mods/bakers/core/router.js");

beforeEach(() => {
  reset();
  registry._resetForTests();
});

test("viewOf returns the view a route registered", () => {
  class V {}
  registry.define("route", "x.v", { view: V });
  expect(viewOf("x.v")).toBe(V);
});

test("viewOf is null for an unknown route", () => {
  expect(viewOf("no.such.route")).toBeNull();
});

test("openRoute sends the merged spec and returns the overlay id", () => {
  registry.define("route", "x.pop", { view: class {}, open: { kind: "popup", width: 220 } });
  const id = openRoute("x.pop", { ticket: "T-1" }, { at: { x: 1, y: 2 } });
  expect(id).toBe("overlay-1");
  expect(env.calls.filter((c: any) => c.fn === "openOverlay").map((c: any) => c.args[0])).toEqual([
    {
      mod: "bakers",
      props: { view: "x.pop", ticket: "T-1" },
      kind: "popup",
      width: 220,
      at: { x: 1, y: 2 },
    },
  ]);
});

test("openRoute: extra wins over open; a route without open sends only mod and props", () => {
  registry.define("route", "x.a", { view: class {}, open: { width: 220 } });
  registry.define("route", "x.b", { view: class {} });
  openRoute("x.a", {}, { width: 480 });
  openRoute("x.b");
  expect(env.calls.filter((c: any) => c.fn === "openOverlay").map((c: any) => c.args[0])).toEqual([
    { mod: "bakers", props: { view: "x.a" }, width: 480 },
    { mod: "bakers", props: { view: "x.b" } },
  ]);
});

test("openRoute for an unknown route opens nothing and returns null", () => {
  expect(openRoute("no.such.route")).toBeNull();
  expect(env.calls.filter((c: any) => c.fn === "openOverlay")).toEqual([]);
});

test("openLayout turns route blocks into bakers blocks and keeps terminal blocks", () => {
  const id = openLayout(
    {
      type: "column",
      radius: 16,
      children: [
        {
          type: "block",
          size: { px: 42 },
          content: { route: "x.bar", params: { terminal: "t7" } },
        },
        { type: "row", children: [{ type: "block", content: { route: "x.plain" } }] },
        { type: "block", content: { terminal: "t7" } },
      ],
    },
    { kind: "window", key: "k", width: 0.7 },
  );
  expect(id).toBe("overlay-1");
  expect(env.calls.filter((c: any) => c.fn === "openOverlay").map((c: any) => c.args[0])).toEqual([
    {
      layout: {
        type: "column",
        radius: 16,
        children: [
          {
            type: "block",
            size: { px: 42 },
            content: { mod: "bakers", props: { view: "x.bar", terminal: "t7" } },
          },
          {
            type: "row",
            children: [{ type: "block", content: { mod: "bakers", props: { view: "x.plain" } } }],
          },
          { type: "block", content: { terminal: "t7" } },
        ],
      },
      kind: "window",
      key: "k",
      width: 0.7,
    },
  ]);
});
