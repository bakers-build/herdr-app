// ui/components/related: the lists other modules add to an object's detail, in their four states.
import { beforeEach, expect, test } from "bun:test";
import { click, env, find, flush, reset, texts } from "../harness";

const { related }: any = await import("../../mods/bakers/ui/components/related.js");
const registry: any = await import("../../mods/bakers/core/registry.js");

const performed: any[] = [];
beforeEach(() => {
  reset();
  registry._resetForTests();
  performed.length = 0;
  for (const name of ["gadget.open", "gadget.refresh"])
    registry.define("action", name, { run: (...args: any[]) => performed.push([name, ...args]) });
});

const row = { id: "g1", label: "Gadget one", note: "on" };
function gadgets(def: any) {
  registry.define("manage.related", "gadgets", {
    of: "boxes",
    label: "Gadgets",
    open: (id: string) => ["gadget.open", id],
    rows: () => [row],
    ...def,
  });
  const [el] = related("boxes", "b1");
  return el;
}
const broken = { loaded: true, error: new Error("HTTP 500") };

test("without state it draws its rows, or None; a click performs its open", async () => {
  const el = gadgets({});
  expect(texts(el)).toEqual(["Gadgets", "Gadget one", "on"]);
  click(find(el, "related-g1"));
  await flush(1);
  expect(performed).toEqual([["gadget.open", "g1"]]);
  expect(texts(gadgets({ rows: () => [] }))).toEqual(["Gadgets", "None"]);
});

test("not loaded says so, loaded and empty is None", () => {
  const none = { rows: () => [] };
  expect(texts(gadgets({ ...none, state: () => ({ loaded: false, error: null }) }))).toEqual([
    "Gadgets",
    "Loading…",
  ]);
  expect(texts(gadgets({ ...none, state: () => ({ loaded: true, error: null }) }))).toEqual([
    "Gadgets",
    "None",
  ]);
});

test("an error shows with Retry, never as None, and keeps the rows read before", async () => {
  const retry = ["gadget.refresh"];
  const empty = gadgets({ rows: () => [], state: () => broken, retry });
  expect(texts(empty)).toEqual(["Gadgets", "HTTP 500", "Retry"]);
  const el = gadgets({ state: () => broken, retry });
  expect(texts(el)).toEqual(["Gadgets", "HTTP 500", "Retry", "Gadget one", "on"]);
  click(find(el, "retry"));
  await flush(1);
  expect(performed).toEqual([["gadget.refresh"]]);
});

test("a row of a list without open is no link", () => {
  const el = gadgets({ open: undefined });
  expect(texts(el)).toEqual(["Gadgets", "Gadget one", "on"]);
  const drawn = find(el, "related-g1");
  expect(drawn.calls.on_click).toBeUndefined();
  expect(drawn.calls.cursor_pointer).toBeUndefined();
});

test("lists stand in their order, a long label is cut", () => {
  registry.define("manage.related", "last", {
    of: "boxes",
    label: "Last",
    order: 2,
    rows: () => [],
  });
  registry.define("manage.related", "first", {
    of: "boxes",
    label: "First",
    order: 1,
    open: (id: string) => ["gadget.open", id],
    rows: () => [row],
  });
  registry.define("manage.related", "other", { of: "bags", label: "Other", rows: () => [] });
  const all = related("boxes", "b1");
  expect(all.map((el: any) => texts(el)[0])).toEqual(["First", "Last"]);
  expect(find(all[0], "related-g1").nodes[0].calls.truncate).toEqual([]);
  expect(env.calls).toEqual([]);
});

const tool = (o: any = {}) => ({
  tool: () => ({ label: "New gadget", action: ["gadget.new", "b1"], reason: null, ...o }),
});

test("a tool stands beside the label and performs its action", async () => {
  registry.define("action", "gadget.new", {
    run: (...a: any[]) => performed.push(["gadget.new", ...a]),
  });
  const el = gadgets(tool());
  expect(texts(el)).toEqual(["Gadgets", "New gadget", "Gadget one", "on"]);
  click(find(el, "related-tool-gadgets"));
  await flush(1);
  expect(performed).toEqual([["gadget.new", "b1"]]);
  expect(texts(gadgets({ tool: () => null }))).toEqual(["Gadgets", "Gadget one", "on"]);
});

test("a tool with a reason is disabled and shows the reason as tooltip", () => {
  const button = find(gadgets(tool({ reason: "No box is free" })), "related-tool-gadgets");
  expect(button.calls.disabled).toEqual([true]);
  expect(button.calls.tooltip).toEqual(["No box is free"]);
  expect(button.calls.on_click).toBeUndefined();
});

test("a row with a reason is no link and shows it", () => {
  const el = gadgets({ rows: () => [{ ...row, reason: "Not started" }] });
  expect(texts(el)).toEqual(["Gadgets", "Gadget one", "on", "Not started"]);
  const drawn = find(el, "related-g1");
  expect(drawn.calls.on_click).toBeUndefined();
  expect(drawn.calls.cursor_pointer).toBeUndefined();
});

test("a row's tools perform their own action, not the row's", async () => {
  registry.define("action", "gadget.stop", {
    run: (...a: any[]) => performed.push(["gadget.stop", ...a]),
  });
  const tools = [{ id: "stop", label: "Stop", action: ["gadget.stop", "g1"] }];
  const el = gadgets({ rows: () => [{ ...row, tools }] });
  expect(texts(el)).toEqual(["Gadgets", "Gadget one", "on", "Stop"]);
  const c = click(find(el, "related-g1-stop"));
  await flush(1);
  expect(c.stopped).toBe(true);
  expect(performed).toEqual([["gadget.stop", "g1"]]);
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
});

test("an optional list without rows is not drawn; with rows it is", () => {
  expect(gadgets({ optional: true, rows: () => [] })).toBeUndefined();
  expect(texts(gadgets({ optional: true }))).toEqual(["Gadgets", "Gadget one", "on"]);
});

/** A view as a contribution's route names it, with what it was asked. */
function drawing() {
  const asked: string[] = [];
  const view = {
    show: (id: string) => void asked.push(`show ${id}`),
    render: () => {
      asked.push("render");
      return "drawn by its view";
    },
  };
  return { asked, views: { gadgets: view } };
}

test("a contribution's view draws in place of its rows, told the object first", () => {
  gadgets({ state: () => broken });
  const { asked, views } = drawing();
  const [el] = related("boxes", "b1", views);
  expect(texts(el)).toEqual(["Gadgets", "HTTP 500", "drawn by its view"]);
  expect(asked).toEqual(["show b1", "render"]);
});

test("without rows a view is told the object but does not draw", () => {
  gadgets({ rows: () => [] });
  const { asked, views } = drawing();
  expect(texts(related("boxes", "b2", views)[0])).toEqual(["Gadgets", "None"]);
  expect(asked).toEqual(["show b2"]);
  gadgets({ rows: () => [], optional: true });
  expect(related("boxes", "b3", views)).toEqual([]);
  expect(asked).toEqual(["show b2", "show b3"]);
});
