import { beforeEach, expect, test } from "bun:test";
import { reset } from "../harness";

const tabs: any = await import("../../mods/bakers/core/tabs.js");
const registry: any = await import("../../mods/bakers/core/registry.js");

function note() {
  registry.define("tab", "note", {
    route: "note.view",
    props: (k: string) => ({ note: k }),
    match: /^(N\d+) (\S+)$/,
  });
}

beforeEach(() => {
  reset();
  registry._resetForTests();
  note();
});

test("a tab's name tells its kind, key and rest", () => {
  expect(tabs.parseName("N1 draft")).toEqual({ kind: "note", key: "N1", rest: "draft" });
  expect(tabs.parseName("Notes")).toBe(null);
});

test("with no kind registered, parseName is null", () => {
  registry._resetForTests();
  expect(tabs.parseName("N1 draft")).toBe(null);
});
