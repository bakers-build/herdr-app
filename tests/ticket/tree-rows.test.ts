// The rows of the tree: projects by name, their tickets below, under the filter and the search.
import { expect, test } from "bun:test";
import "../harness";

const { treeRows, OTHER }: any = await import("../../mods/bakers/ticket/presenter/tree.js");
const { DEFAULT_FILTER }: any = await import("../../mods/bakers/ticket/filter.js");

const w1 = { uuid: "w1", name: "acme", slug: null };
const w2 = { uuid: "w2", name: "zeta", slug: null };
const PROJECTS = [
  { uuid: "p1", name: "shop", key: "SHOP", workspace: w1 },
  { uuid: "p2", name: "Api", key: "ACMEAPI", workspace: w1 },
  { uuid: "p3", name: "empty", key: "NIL", workspace: w1 },
];
const ticket = (id: string, project: string | null, state = "plan", extra: any = {}) => ({
  id,
  uuid: `u-${id}`,
  project,
  state,
  title: `Title ${id}`,
  closed: ["done", "cancelled"].includes(state),
  labels: [],
  assignee: null,
  type: null,
  runOwners: [],
  ...extra,
});
const RECORDS = [
  ticket("SHOP-1", "p1", "review", { labels: ["ui"], runOwners: ["me"], run: { uuid: "r1" } }),
  ticket("SHOP-2", "p1", "qualification", { title: "Pay by card", runOwners: ["me"] }),
  ticket("SHOP-3", "p1", "done"),
  ticket("API-1", "p2", "working", { labels: ["ui"] }),
];
const rows = (o: any = {}) =>
  treeRows({
    projects: PROJECTS,
    records: RECORDS,
    filter: { ...DEFAULT_FILTER, ...o.filter },
    query: o.query ?? "",
    user: { uuid: "me", name: "cw" },
    unfolded: o.unfolded ?? [],
    ...o.more,
  });
/** Rows in short: "▾ shop 2" for a project, "SHOP-1" for a ticket. */
const short = (o?: any) =>
  rows(o).rows.map((r: any) =>
    r.kind === "project" ? `${r.unfolded ? "▾" : "▸"} ${r.name} ${r.open}` : r.id,
  );

test("projects by name, with the number of open tickets; done and cancelled do not count", () => {
  expect(short()).toEqual(["▸ Api 1", "▸ shop 2"]);
  expect(rows().rows[1]).toEqual({
    kind: "project",
    uuid: "p1",
    name: "shop",
    workspace: null,
    open: 2,
    running: 1,
    unfolded: false,
    named: false,
    pinned: false,
  });
});

test("unfolded projects show their tickets in workflow order", () => {
  expect(short({ unfolded: ["p1"] })).toEqual(["▸ Api 1", "▾ shop 2", "SHOP-2", "SHOP-1"]);
  expect(rows({ unfolded: ["p1"] }).rows[2]).toEqual({
    kind: "ticket",
    id: "SHOP-2",
    uuid: "u-SHOP-2",
    project: "p1",
    title: "Pay by card",
    runs: [],
    machine: null,
  });
});

test("a project without open tickets is missing, and found by its name or key", () => {
  expect(short().join()).not.toContain("empty");
  expect(short({ query: "EMPT" })).toEqual(["▸ empty 0"]);
  expect(short({ query: "nil" })).toEqual(["▸ empty 0"]);
});

test("a filter or a search leaves the matching tickets and folds nothing", () => {
  expect(short({ filter: { label: "ui" } })).toEqual(["▸ Api 1", "▸ shop 1"]);
  expect(short({ filter: { label: "ui" }, unfolded: ["p1"] })).toEqual([
    "▸ Api 1",
    "▾ shop 1",
    "SHOP-1",
  ]);
  expect(short({ query: " CARD " })).toEqual(["▸ shop 1"]);
  expect(short({ query: "shop-1", unfolded: ["p1"] })).toEqual(["▾ shop 1", "SHOP-1"]);
  expect(rows({ query: "nothing like it" })).toEqual({ rows: [], first: null, projects: 0 });
});

test("a project found only by its name keeps its fold and has all its tickets", () => {
  expect(short({ query: "api", more: { records: [ticket("X-1", "p2")] } })).toEqual(["▸ Api 1"]);
  expect(
    short({ query: "api", unfolded: ["p2"], more: { records: [ticket("X-1", "p2")] } }),
  ).toEqual(["▾ Api 1", "X-1"]);
});

test("My runs and Label together narrow both", () => {
  const unfolded = ["p1"];
  expect(short({ unfolded, filter: { myRuns: true } })).toEqual(["▾ shop 2", "SHOP-2", "SHOP-1"]);
  expect(short({ unfolded, filter: { myRuns: true, label: "ui" } })).toEqual([
    "▾ shop 1",
    "SHOP-1",
  ]);
});

test("tickets of a project the list does not know stand under Other, last", () => {
  const records = [ticket("Z-1", "gone"), ticket("Z-2", null), ...RECORDS];
  expect(short({ unfolded: [OTHER], more: { records } })).toEqual([
    "▸ Api 1",
    "▸ shop 2",
    "▾ Other 2",
    "Z-1",
    "Z-2",
  ]);
});

test("Recently closed lists the closed tickets it is given in their order", () => {
  const records = [ticket("SHOP-9", "p1", "done"), ticket("SHOP-8", "p1", "cancelled")];
  expect(short({ filter: { states: ["closed"] }, unfolded: ["p1"], more: { records } })).toEqual([
    "▾ shop 2",
    "SHOP-9",
    "SHOP-8",
  ]);
});

test("with more than one workspace a project names its own, and is found by it", () => {
  const projects = [...PROJECTS, { uuid: "p4", name: "site", key: "SITE", workspace: w2 }];
  const more = { projects };
  expect(rows({ more }).rows.map((r: any) => r.workspace)).toEqual(["acme", "acme"]);
  expect(short({ query: "zeta", more })).toEqual(["▸ site 0"]);
  expect(short({ query: "acme" })).toEqual(["▸ Api 1"]); // one workspace: only its key says acme
});

test("the project filter leaves one project; the search finds no other by its name", () => {
  expect(short({ filter: { project: "p1" } })).toEqual(["▸ shop 2"]);
  expect(short({ filter: { project: "p1", label: "ui" }, unfolded: ["p1"] })).toEqual([
    "▾ shop 1",
    "SHOP-1",
  ]);
  expect(short({ filter: { project: "p1" }, query: "api" })).toEqual([]);
  expect(short({ filter: { project: "p3" } })).toEqual([]);
});

test("an epic is no row and counts nowhere; the search and the filter Type: epic find it", () => {
  const epic = ticket("SHOP-9", "p1", "working", { type: "epic", run: { uuid: "r9" } });
  const more = { records: [...RECORDS, epic] };
  const unfolded = ["p1"];
  expect(short({ unfolded, more })).toEqual(["▸ Api 1", "▾ shop 2", "SHOP-2", "SHOP-1"]);
  expect(rows({ more }).rows[1].running).toBe(1);
  expect(short({ unfolded, more, query: "shop-9" })).toEqual(["▾ shop 1", "SHOP-9"]);
  expect(short({ unfolded, more, filter: { type: "epic" } })).toEqual(["▾ shop 1", "SHOP-9"]);
  // found by its name alone, the project has its tickets as without the search
  const only = { records: [ticket("X-1", "p1"), { ...epic, id: "X-2", title: "Checkout" }] };
  expect(short({ unfolded, more: only, query: "shop" })).toEqual(["▾ shop 1", "X-1"]);
});

test("a project with nothing open but epics stays in the tree, to reach its overview", () => {
  const epic = ticket("NIL-1", "p3", "plan", { type: "epic" });
  const done = ticket("API-9", "p2", "done", { type: "epic" });
  const more = { records: [epic, done] };
  expect(short({ more, unfolded: ["p3"] })).toEqual(["▾ empty 0"]);
  // a filter or a search leaves what matches
  expect(short({ more, filter: { label: "ui" } })).toEqual([]);
  expect(short({ more, query: "shop" })).toEqual(["▸ shop 0"]);
});

test("the project filter keeps a project that has only epics", () => {
  const more = { records: [ticket("NIL-1", "p3", "working", { type: "epic" })] };
  expect(short({ filter: { project: "p3" }, more })).toEqual(["▸ empty 0"]);
  expect(short({ filter: { project: "p3", label: "ui" }, more })).toEqual([]);
});

const PINNED = { pins: ["p1", "gone"], pinnedOnly: true };

test("the switch leaves the pinned projects; a pin of a project that is gone leaves no row", () => {
  const { rows: all, projects } = rows({ more: PINNED });
  expect(all.map((r: any) => [r.uuid, r.pinned])).toEqual([["p1", true]]);
  expect(projects).toBe(1);
});

test("without the switch a pin marks its project and moves nothing", () => {
  const more = { pins: ["p1"], pinnedOnly: false };
  expect(rows({ more }).rows.map((r: any) => [r.name, r.pinned])).toEqual([
    ["Api", false],
    ["shop", true],
  ]);
  expect(rows({ more }).projects).toBe(2);
});

test("the search looks in every project, also with the switch on", () => {
  expect(short({ query: "title api", more: PINNED })).toEqual(["▸ Api 1"]);
});

test("switch and filter together leave only pinned projects with matches", () => {
  expect(short({ filter: { states: ["review"] }, more: PINNED })).toEqual(["▸ shop 1"]);
  expect(short({ filter: { states: ["working"] }, more: PINNED })).toEqual([]);
});

test("a pinned project without open tickets is listed with the switch on only", () => {
  const more = { pins: ["p3"], pinnedOnly: true };
  expect(short({ more })).toEqual(["▸ empty 0"]);
  expect(short({ more: { ...more, pinnedOnly: false } })).toEqual(["▸ Api 1", "▸ shop 2"]);
  expect(short({ more, filter: { label: "ui" } })).toEqual([]);
});

test("Other is no project: it is never counted, and the switch hides it", () => {
  const records = [ticket("Z-1", "gone"), ...RECORDS];
  const all = rows({ more: { records } });
  expect(all.rows.map((r: any) => r.name)).toEqual(["Api", "shop", "Other"]);
  expect(all.projects).toBe(2);
  expect(short({ more: { records, ...PINNED } })).toEqual(["▸ shop 2"]);
});
