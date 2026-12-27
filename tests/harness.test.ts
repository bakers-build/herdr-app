import { beforeEach, expect, test } from "bun:test";
import { click, env, find, load, reset, runs, texts, writes } from "./harness";

const herdr: any = await import("herdr");

beforeEach(reset);

test("harness evaluates a view and records run()", async () => {
  const Click = await load("../tests/fixtures/click/main.js");
  const root = new Click().render();
  expect(texts(root)).toEqual(["Go"]);
  click(find(root, "go"));
  expect(env.calls).toContainEqual({ fn: "run", args: ["tab.select", { index: 1 }] });
});

/** A value whose deepest leaf sits `levels` below the argument itself. */
const nested = (levels: number): any => {
  let v: any = "leaf";
  for (let i = 0; i < levels; i++) v = i % 2 ? [v] : { v };
  return v;
};
const LIMIT = "a host argument may not nest more than 16 levels deep";

test("run() takes an argument 16 levels deep and refuses 17, as Herdr does", () => {
  herdr.run("x", nested(16));
  expect(runs()).toHaveLength(1);
  expect(() => herdr.run("x", nested(17))).toThrow(new TypeError(LIMIT));
  // a refused call never reaches Herdr
  expect(runs()).toHaveLength(1);
});

test("the limit holds for every host call; a string counts as one level", () => {
  expect(() => herdr.setShared("k", nested(17))).toThrow(LIMIT);
  expect(() => herdr.notify(nested(17))).toThrow(LIMIT);
  expect(() => herdr.exec("x", nested(17))).toThrow(LIMIT);
  expect(() => herdr.hc(nested(17))).toThrow(LIMIT);
  expect(() => herdr.run("x", { layout: JSON.stringify(nested(40)) })).not.toThrow();
});

test("herdr-app do layout.set through exec is answered apart from env.exec, and recorded", async () => {
  const args = ["do", "layout.set", JSON.stringify({ layout: { id: "root" } })];
  expect(await herdr.exec("herdr-app", args)).toEqual({
    code: 0,
    stdout: '{"ok":true}',
    stderr: "",
  });
  herdr.run("layout.show", { id: "run" });
  expect(writes()).toEqual([
    ["layout.set", { layout: { id: "root" } }],
    ["layout.show", { id: "run" }],
  ]);
  env.herdrApp = async () => ({ code: 1, stdout: '{"error":"no"}', stderr: "" });
  expect((await herdr.exec("/home/dev/.local/bin/herdr-app", args)).code).toBe(1);
});
