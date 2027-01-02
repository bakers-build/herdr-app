// The rows of the tree: projects by name, their tickets below, under the filter and the search.
import { expect, test } from "bun:test";
import "../harness";

const { treeRows, myProjects, OTHER }: any = await import(
  "../../mods/bakers/ticket/presenter/tree.js"
);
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

/** The tickets of an unfolded shop, newest created first, with the states mixed. */
const day = (n: number) => ({ created: `2027-01-0${n}T10:00:00+00:00` });
const MIXED = [
  ticket("SHOP-7", "p1", "qualification", day(1)),
  ticket("SHOP-3", "p1", "review", day(4)),
  ticket("SHOP-5", "p1", "working", day(3)),
  ticket("SHOP-9", "p1", "plan", day(2)),
];

test("a project's tickets stand newest created first, whatever their state", () => {
  const list = (records: any[], o: any = {}) =>
    short({ unfolded: ["p1"], more: { records }, ...o }).slice(1);
  const order = ["SHOP-3", "SHOP-5", "SHOP-9", "SHOP-7"];
  expect(list(MIXED)).toEqual(order);
  expect(list([...MIXED].reverse())).toEqual(order);
  expect(list(MIXED, { query: "shop-" })).toEqual(order);
  expect(list(MIXED, { filter: { states: ["plan", "review"] } })).toEqual(["SHOP-3", "SHOP-9"]);
});

test("a change or a run moves no ticket", () => {
  const changed = MIXED.map((r) =>
    r.id === "SHOP-7"
      ? {
          ...r,
          state: "working",
          changed: "2027-01-09T10:00:00+00:00",
          run: { uuid: "r" },
          runOwners: ["me"],
        }
      : r,
  );
  expect(short({ unfolded: ["p1"], more: { records: changed } }).slice(1)).toEqual(
    short({ unfolded: ["p1"], more: { records: MIXED } }).slice(1),
  );
});

test("tickets created at the same time stand by number, then by uuid, also under Other", () => {
  const same = ["Z-9", "Z-10", "A-10", "Z-2"].map((id) => ticket(id, "gone", "plan", day(1)));
  const late = ticket("B-1", null, "review", day(2));
  const order = ["B-1", "Z-10", "A-10", "Z-9", "Z-2"].sort();
  for (const records of [[...same, late], [late, ...same].reverse()]) {
    const shown = short({ unfolded: [OTHER], more: { records } }).slice(1);
    expect([...shown].sort()).toEqual(order);
    expect(shown).toEqual(["B-1", "A-10", "Z-10", "Z-9", "Z-2"]);
  }
});

const RUNS = [
  ticket("SHOP-1", "p1", "review", { runOwners: ["me"], run: { uuid: "r1" } }),
  ticket("SHOP-2", "p1", "plan", { runOwners: ["you"], run: { uuid: "r2" } }),
  ticket("SHOP-3", "p1", "working", { runOwners: ["you", "me"], run: { uuid: "r3" } }),
  ticket("SHOP-4", "p1"),
  ticket("API-1", "p2", "working", { runOwners: ["you"], run: { uuid: "r4" } }),
];
const numbers = (o: any) =>
  rows({ ...o, more: { records: RUNS, ...o?.more } })
    .rows.filter((r: any) => r.kind === "project")
    .map((r: any) => [r.uuid, r.open, r.running, r.mine]);

test("the dot counts the tickets with an active run of mine; without one there is no dot", () => {
  expect(numbers({})).toEqual([
    ["p2", 1, null, false],
    ["p1", 4, 2, false],
  ]);
  expect(numbers({ filter: { states: ["review"] } })).toEqual([["p1", 1, 1, false]]);
});

test("with the dot on a project lists as many tickets as its number says; the others stay", () => {
  const o = { unfolded: ["p1", "p2"], more: { records: RUNS, onlyMine: ["p1"] } };
  expect(short(o)).toEqual(["▾ Api 1", "API-1", "▾ shop 4", "SHOP-3", "SHOP-1"]);
  expect(numbers(o)).toEqual([
    ["p2", 1, null, false],
    ["p1", 4, 2, true],
  ]);
});

test("a search or a filter that hides my runs leaves the dot with 0, to switch it off", () => {
  const o = { query: "shop-4", unfolded: ["p1"], more: { onlyMine: ["p1"] } };
  expect(numbers(o)).toEqual([["p1", 1, 0, true]]);
  const found = rows({ ...o, more: { records: RUNS, onlyMine: ["p1"] } });
  expect(found.rows).toHaveLength(1);
  expect(found.first).toBe(null); // Enter opens no ticket that is not shown
});

test("the projects with a run of mine, whatever the filter hides; an epic's counts only as a row", () => {
  const projects = PROJECTS;
  const user = { uuid: "me", name: "cw" };
  const of = (records: any[], filter: any = {}) =>
    [...myProjects({ projects, records, user, filter: { ...DEFAULT_FILTER, ...filter } })].sort();
  expect(of(RUNS, { label: "none", states: ["plan"] })).toEqual(["p1"]);
  expect(of([ticket("Z-1", "gone", "plan", { runOwners: ["me"] })])).toEqual([OTHER]);
  const epic = ticket("API-9", "p2", "plan", { type: "epic", runOwners: ["me"] });
  expect(of([epic])).toEqual([]);
  expect(of([epic], { type: "epic" })).toEqual(["p2"]);
});

test("projects by name, with the number of open tickets; done and cancelled do not count", () => {
  expect(short()).toEqual(["▸ Api 1", "▸ shop 2"]);
  expect(rows().rows[1]).toEqual({
    kind: "project",
    uuid: "p1",
    name: "shop",
    workspace: null,
    open: 2,
    running: 2,
    mine: false,
    unfolded: false,
    named: false,
    pinned: false,
  });
});

test("unfolded projects show their tickets", () => {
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
    "Z-2",
    "Z-1",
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
  const epic = ticket("SHOP-9", "p1", "working", {
    type: "epic",
    run: { uuid: "r9" },
    runOwners: ["me"],
  });
  const more = { records: [...RECORDS, epic] };
  const unfolded = ["p1"];
  expect(short({ unfolded, more })).toEqual(["▸ Api 1", "▾ shop 2", "SHOP-2", "SHOP-1"]);
  expect(rows({ more }).rows[1].running).toBe(2);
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

test("Recently closed lists a project's tickets also with its dot on, which has none of them", () => {
  const records = [ticket("SHOP-9", "p1", "done"), ticket("SHOP-8", "p1", "cancelled")];
  const o = { filter: { states: ["closed"] }, unfolded: ["p1"] };
  expect(short({ ...o, more: { records, onlyMine: ["p1"] } })).toEqual([
    "▾ shop 2",
    "SHOP-9",
    "SHOP-8",
  ]);
  expect(numbers({ ...o, more: { records, onlyMine: ["p1"] } })).toEqual([["p1", 2, null, false]]);
});
