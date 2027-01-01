// ui/components/related: a list beside an open object, in its four states, its rows as the boards have them.
import { beforeEach, expect, test } from "bun:test";
import { click, env, find, flush, reset, texts } from "../harness";

const { relatedList }: any = await import("../../mods/bakers/ui/components/related.js");
const registry: any = await import("../../mods/bakers/core/registry.js");

const performed: any[] = [];
beforeEach(() => {
  reset();
  registry._resetForTests();
  performed.length = 0;
  for (const name of ["gadget.open", "gadget.refresh", "gadget.stop", "gadget.new"])
    registry.define("action", name, { run: (...args: any[]) => performed.push([name, ...args]) });
});

const row = { id: "g1", meta: ["on", "host"], title: "Gadget one", open: ["gadget.open", "g1"] };
const gadgets = (def: any = {}) => relatedList({ id: "gadgets", rows: () => [row], ...def }, "b1");
const broken = { loaded: true, error: new Error("HTTP 500") };

test("a row is its facts in one line and its title below; a click performs what it opens", async () => {
  const el = gadgets();
  expect(texts(el)).toEqual(["on · host", "Gadget one"]);
  click(find(el, "related-g1"));
  await flush(1);
  expect(performed).toEqual([["gadget.open", "g1"]]);
});

test("a row may begin with an identifier and end with a dot", () => {
  const dot = { state: "attention", title: "Asked a question" };
  const el = gadgets({ rows: () => [{ ...row, name: "SHOP-41", dot }] });
  expect(texts(el)).toEqual(["SHOP-41", "on · host", "Gadget one"]);
  expect(find(el, "run-dot-attention").calls.tooltip).toEqual(["Asked a question"]);
});

test("between rows stands a rule, none before the first or after the last", () => {
  const rows = ["a", "b", "c"].map((id) => ({ ...row, id }));
  const ids = gadgets({ rows: () => rows }).nodes.map((n: any) => n.calls.id?.[0] ?? "rule");
  expect(ids).toEqual(["related-a", "rule", "related-b", "rule", "related-c"]);
});

test("not loaded says so, loaded and empty is None", () => {
  const none = { rows: () => [] };
  expect(texts(gadgets({ ...none, state: () => ({ loaded: false, error: null }) }))).toEqual([
    "Loading…",
  ]);
  expect(texts(gadgets({ ...none, state: () => ({ loaded: true, error: null }) }))).toEqual([
    "None",
  ]);
  expect(texts(gadgets(none))).toEqual(["None"]);
});

test("an error shows with Retry, never as None, and keeps the rows read before", async () => {
  const retry = ["gadget.refresh"];
  const empty = gadgets({ rows: () => [], state: () => broken, retry });
  expect(texts(empty)).toEqual(["HTTP 500", "Retry"]);
  const el = gadgets({ state: () => broken, retry });
  expect(texts(el)).toEqual(["HTTP 500", "Retry", "on · host", "Gadget one"]);
  click(find(el, "retry"));
  await flush(1);
  expect(performed).toEqual([["gadget.refresh"]]);
});

test("a row that opens nothing is no link; why stands below its title", () => {
  const el = gadgets({ rows: () => [{ ...row, open: null, reason: "It is elsewhere" }] });
  expect(texts(el)).toEqual(["on · host", "Gadget one", "It is elsewhere"]);
  const drawn = find(el, "related-g1");
  expect(drawn.calls.on_click).toBeUndefined();
  expect(drawn.calls.cursor_pointer).toBeUndefined();
});

test("a row's tools perform their own action, not the row's", async () => {
  const tools = [{ id: "stop", label: "Stop", action: ["gadget.stop", "g1"] }];
  const el = gadgets({ rows: () => [{ ...row, tools }] });
  expect(texts(el)).toEqual(["on · host", "Gadget one", "Stop"]);
  const c = click(find(el, "related-g1-stop"));
  await flush(1);
  expect(c.stopped).toBe(true);
  expect(performed).toEqual([["gadget.stop", "g1"]]);
});

test("a tool without an action is off", () => {
  const tools = [{ id: "stop", label: "Stopping…", action: null }];
  const el = find(gadgets({ rows: () => [{ ...row, tools }] }), "related-g1-stop");
  expect(el.calls.disabled).toEqual([true]);
  expect(el.calls.on_click).toBeUndefined();
});

test("what adds one stands below the rows; with a reason it is off and says it", async () => {
  const add = (reason: string | null) =>
    gadgets({ add: () => ({ label: "New gadget", action: ["gadget.new", "b1"], reason }) });
  const on = add(null);
  expect(texts(on)).toEqual(["on · host", "Gadget one", "New gadget"]);
  click(find(on, "related-add"));
  await flush(1);
  expect(performed).toEqual([["gadget.new", "b1"]]);
  const off = find(add("No box is free"), "related-add");
  expect(off.calls.on_click).toBeUndefined();
  expect(off.calls.tooltip).toEqual(["No box is free"]);
});

test("state gets the object's id", () => {
  const asked: string[] = [];
  gadgets({
    state: (id: string) => {
      asked.push(id);
      return { loaded: true, error: null };
    },
  });
  expect(asked).toEqual(["b1"]);
  expect(env.calls).toEqual([]);
});
