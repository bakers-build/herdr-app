import { beforeEach, expect, test } from "bun:test";
import { env, reset, runs } from "../harness";

const tabs: any = await import("../../mods/bakers/core/tabs.js");
const registry: any = await import("../../mods/bakers/core/registry.js");

const tab = (id: string, name: string, index: number, extra: any = {}) => ({
  id,
  name,
  index,
  named: true,
  active: false,
  status: null,
  panes: 1,
  zoomed: false,
  settled: false,
  ...extra,
});

function space(...list: any[]) {
  env.spaces = [{ id: "s1", name: "acme-shop", active: true, tabs: list }];
}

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

test("closeWhere closes matching keyed tabs, no other", () => {
  space(
    tab("t0", "Notes", 1),
    tab("t5", "N1 draft", 2),
    tab("t6", "N2 gone", 3),
    tab("t8", "1", 4),
  );
  tabs.closeWhere("note", (t: any) => t.rest === "gone");
  expect(runs()).toEqual([["tab.close", { id: "t6" }]]);
  env.calls.length = 0;
  tabs.closeWhere("note", () => true);
  expect(runs()).toEqual([
    ["tab.close", { id: "t5" }],
    ["tab.close", { id: "t6" }],
  ]);
});

test("with no kind registered, parseName is null and nothing is keyed", () => {
  registry._resetForTests();
  space(tab("t5", "N1 draft", 2), tab("t0", "Notes", 1));
  expect(tabs.parseName("N1 draft")).toBe(null);
  expect(tabs.keyedTabs("note")).toEqual([]);
});
