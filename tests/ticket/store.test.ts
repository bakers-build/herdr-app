import { beforeEach, expect, test } from "bun:test";
import { reset } from "../harness";

const { version }: any = await import("../../mods/bakers/core/signal.js");
const { createStore } = await import("../../mods/bakers/ticket/store.js");
const { activeRun } = await import("../../mods/bakers/run/model.js");
const { onMyRunner, runOwners } = await import("../../mods/bakers/ticket/rules.js");
const format = await import("../../mods/bakers/core/format.js");

beforeEach(reset);

const NOW = Date.parse("2026-11-15T12:00:00Z");
const ago = (min: number) => new Date(NOW - min * 60000).toISOString();

const rows = [
  {
    id: "u41",
    identifier: "SHOP-41",
    title: "Checkout fails with an empty cart",
    state: "working",
    labels: ["Question", "checkout"],
    frozen: true,
    frozen_at: ago(35),
    closed: false,
  },
  {
    id: "u56",
    identifier: "SHOP-56",
    title: "Show delivery date on the product page",
    state: "plan",
    labels: [],
    frozen: false,
    frozen_at: null,
    closed: false,
  },
  {
    id: "u60",
    identifier: "SHOP-60",
    title: "Review me",
    state: "review",
    labels: [],
    frozen: false,
    frozen_at: null,
    closed: false,
  },
  {
    id: "u61",
    identifier: "SHOP-61",
    title: "Qualify me",
    state: "qualification",
    labels: [],
    frozen: false,
    frozen_at: null,
    closed: false,
  },
  {
    id: "u62",
    identifier: "SHOP-62",
    title: "Working quietly",
    state: "working",
    labels: [],
    frozen: false,
    frozen_at: null,
    closed: false,
  },
  {
    id: "u49",
    identifier: "SHOP-49",
    title: "Old one",
    state: "done",
    labels: [],
    frozen: false,
    frozen_at: null,
    closed: true,
  },
];

const details: Record<string, any> = {
  u41: {
    ticket: { ...rows[0], type: "bug", comments: [] },
    runs: [
      {
        uuid: "r1",
        state: "running",
        agent: "claude",
        started_at: (NOW - 60 * 60000) / 1000,
        closed: false,
        owner: "u-me",
      },
    ],
  },
  u56: {
    ticket: { ...rows[1], comments: [{ type: "plan", body: "Plan", created: ago(12) }] },
    runs: [],
  },
  u60: {
    ticket: { ...rows[2], comments: [] },
    runs: [
      {
        uuid: "r2",
        state: "done",
        agent: "claude",
        started_at: (NOW - 120 * 60000) / 1000,
        closed: true,
        owner: "u-me",
      },
    ],
  },
  u61: { ticket: { ...rows[3], comments: [] }, runs: [] },
  u62: {
    ticket: { ...rows[4], comments: [] },
    runs: [
      {
        uuid: "r3",
        state: "running",
        agent: "codex",
        started_at: (NOW - 5 * 60000) / 1000,
        closed: false,
        owner: "u-pg",
      },
    ],
  },
};

const currentUser = async () => ({ uuid: "u-me", name: "pg", names: ["pg"] });

function fakeApi(over: any = {}) {
  const calls: string[] = [];
  const api = {
    calls,
    listOpen: async (tabs: string[] = []) => {
      calls.push(["list", ...tabs].join(" "));
      return rows.map((r) => ({ ...r, runs: [] }));
    },
    listRuns: async (tabs: string[] = []) => {
      calls.push(["runs", ...tabs].join(" "));
      return new Map(Object.entries(details).map(([id, d]) => [id, d.runs]));
    },
    readTicket: async (id: string) => {
      calls.push(`read ${id}`);
      return { ...details[id].ticket, runs: details[id].runs };
    },
    readBlocks: async () => [],
    ...over,
  };
  return api;
}

test("runOwners: whose runners the active runs of a ticket are on, each once", () => {
  expect(
    runOwners([
      { state: "running", owner: "a" },
      { state: "running", owner: "a" },
      { state: "done", owner: "b" },
      { state: "running", owner: null },
      { state: "running", owner: "c" },
    ]),
  ).toEqual(["a", "c"]);
  expect(runOwners([])).toEqual([]);
});

test("an expired run is not active, although the server leaves it open", () => {
  const expired = { state: "expired", closed: false, owner: "a" };
  expect(activeRun([expired])).toBeNull();
  expect(runOwners([expired])).toEqual([]);
  for (const state of ["claimed", "running"]) {
    expect(activeRun([expired, { ...expired, state }])).toMatchObject({ state });
    expect(runOwners([{ ...expired, state }])).toEqual(["a"]);
  }
});

test("onMyRunner: one active run on a runner of mine is enough; unknown is no match", () => {
  expect(onMyRunner({ runOwners: ["b", "a"] }, { uuid: "a" })).toBe(true);
  expect(onMyRunner({ runOwners: ["b"] }, { uuid: "a" })).toBe(false);
  expect(onMyRunner({ runOwners: ["a"] }, null)).toBe(false);
  expect(onMyRunner({ runOwners: [] }, {})).toBe(false);
  expect(onMyRunner({ runOwners: [undefined] }, {})).toBe(false);
  expect(onMyRunner({}, { uuid: "a" })).toBe(false);
});

test("format.age", () => {
  expect(format.age(35 * 60000)).toBe("35m");
  expect(format.age(20 * 1000)).toBe("1m");
  expect(format.age(2 * 3600000 + 5)).toBe("2h");
  expect(format.age(3 * 86400000)).toBe("3d");
  expect(format.age(null)).toBe("");
});

test("records carry the newest run's start and the active run, and no reason", async () => {
  const store = createStore(fakeApi(), { now: () => NOW });
  await store.load();
  const byId = Object.fromEntries(store.records().map((r: any) => [r.id, r]));
  expect(byId["SHOP-41"].since).toBe(NOW - 60 * 60000);
  expect(byId["SHOP-41"].run).toMatchObject({ agent: "claude", state: "running" });
  expect(byId["SHOP-56"].since).toBeNull();
  expect(byId["SHOP-60"].since).toBe(NOW - 120 * 60000);
  for (const r of store.records()) expect(r).not.toHaveProperty("why");
  expect(store.partial("SHOP-41")).not.toHaveProperty("why");
  expect(store.partial("SHOP-41")).not.toHaveProperty("since");
});

test("myRuns() holds the tickets with an active run on my runner, not a plan, a review or another's run", async () => {
  const store = createStore(fakeApi({ currentUser }), { now: () => NOW });
  await store.load();
  expect(store.myRuns()).toEqual({ count: 1, ids: ["SHOP-41"] });
});

test("myRuns() is empty, without an error, while the signed-in user is unknown", async () => {
  const failing = async () => {
    throw new Error("no");
  };
  for (const user of [async () => null, failing, undefined]) {
    const store = createStore(fakeApi({ currentUser: user }), { now: () => NOW });
    await store.load();
    expect(store.myRuns()).toEqual({ count: 0, ids: [] });
    expect(store.error).toBeNull();
  }
});

test("a refresh is one list and one runs read over every project, no read per ticket", async () => {
  const api = fakeApi();
  const store = createStore(api, { now: () => NOW });
  await store.load();
  expect(api.calls).toEqual(["list", "runs"]);
});

test("a refresh asks for the open tickets together with the tickets of the open tabs", async () => {
  const api = fakeApi();
  const store = createStore(api, { now: () => NOW, tabs: () => ["SHOP-49", "SHOP-41"] });
  await store.load();
  expect(api.calls.slice(0, 2)).toEqual(["list SHOP-49 SHOP-41", "runs SHOP-49 SHOP-41"]);
});

test("the runs read apart are joined to their tickets: active run and since", async () => {
  const store = createStore(fakeApi(), { now: () => NOW });
  await store.load();
  expect(store.tickets.find((t: any) => t.id === "u41").runs).toEqual(details.u41.runs);
  expect(store.tickets.find((t: any) => t.id === "u56").runs).toEqual([]);
  const r41 = store.byId("SHOP-41");
  expect(r41.run).toEqual(details.u41.runs[0]);
  expect(r41.since).toBe(NOW - 60 * 60000);
  expect(r41.runOwners).toEqual(["u-me"]);
  expect(store.byId("SHOP-60").run).toBeNull();
  expect(store.byId("SHOP-60").runOwners).toEqual([]);
});

test("byId finds by identifier or uuid; a refresh signals when it begins and when it lands", async () => {
  const store = createStore(fakeApi(), { now: () => NOW });
  const before = version();
  const loaded = store.load();
  expect(version()).toBe(before + 1);
  await loaded;
  expect(store.byId("SHOP-41").uuid).toBe("u41");
  expect(store.byId("u41").id).toBe("SHOP-41");
  expect(version()).toBeGreaterThan(before + 1);
});

test("a failing refresh keeps the error and the old rows", async () => {
  let fail = false;
  const api = fakeApi({
    listOpen: async () => {
      if (fail) throw Object.assign(new Error("bakers offline: not found"), { offline: true });
      return rows.map((r) => ({ ...r, runs: [] }));
    },
  });
  const store = createStore(api, { now: () => NOW });
  await store.load();
  fail = true;
  await store.refresh();
  expect(store.error.message).toBe("bakers offline: not found");
  expect(store.records().length).toBe(6);
});

test("ticket(id) returns the detail with its runs", async () => {
  const store = createStore(fakeApi(), { now: () => NOW });
  await store.load();
  const d = await store.ticket("SHOP-41");
  expect(d).not.toHaveProperty("why");
  expect(d.ticket.type).toBe("bug");
  expect(d.runs.length).toBe(1);
  expect(d).not.toHaveProperty("since");
});

test("a record carries the ticket's type", async () => {
  const api = fakeApi({
    listOpen: async () => [{ ...rows[0], type: "bug", runs: [] }],
  });
  const store = createStore(api, { now: () => NOW });
  await store.load();
  expect(store.records()[0].type).toBe("bug");
});

test("load reads the signed-in user once, after the first refresh", async () => {
  const calls: string[] = [];
  const api = fakeApi({
    currentUser: async () => {
      calls.push("user");
      return { uuid: "me", name: "Pascal Glass" };
    },
  });
  const store = createStore(api, { now: () => NOW });
  expect(store.user).toBeNull();
  await store.load();
  await store.load();
  expect(store.user).toEqual({ uuid: "me", name: "Pascal Glass" });
  expect(calls).toEqual(["user"]);
});

test("a failing user read leaves the user null and loading intact", async () => {
  const api = fakeApi({
    currentUser: async () => {
      throw new Error("no");
    },
  });
  const store = createStore(api, { now: () => NOW });
  await store.load();
  expect(store.user).toBeNull();
  expect(store.tickets.length).toBeGreaterThan(0);
});

test("a refresh retries a failed user read until a user is set, never two at once", async () => {
  let reads = 0;
  let fail = true;
  let release = () => {};
  const api = fakeApi({
    currentUser: async () => {
      reads++;
      if (fail) throw new Error("transient");
      await new Promise<void>((r) => (release = r));
      return { uuid: "me", name: "Pascal Glass", names: ["Pascal Glass"] };
    },
  });
  const store = createStore(api, { now: () => NOW });
  await store.load();
  expect(store.user).toBeNull();
  expect(reads).toBe(1);
  fail = false;
  const first = store.refresh();
  const second = store.refresh(); // while the retry is still reading
  await new Promise((r) => setTimeout(r, 0));
  expect(reads).toBe(2);
  release();
  await Promise.all([first, second]);
  expect(store.user).toEqual({ uuid: "me", name: "Pascal Glass", names: ["Pascal Glass"] });
  const before = version();
  await store.refresh();
  expect(reads).toBe(2); // set: no more reads
  expect(version()).toBe(before + 2); // it began, it landed
});

test("a refresh of the detail keeps a body the user already opened", async () => {
  const store = createStore(
    fakeApi({
      readTicket: async () => ({
        id: "u41",
        identifier: "SHOP-41",
        runs: [],
        comments: [
          { id: "p0", type: "plan", created: "2026-01-01T10:00:00Z", body: "", loaded: false },
        ],
      }),
    }),
    { now: () => NOW },
  );
  const first = await store.ticket("u41");
  first.comments[0].body = "Older plan text";
  first.comments[0].loaded = true;
  const again = await store.ticket("u41");
  expect(again.comments[0]).toMatchObject({ body: "Older plan text", loaded: true });
  expect(store.cached("u41").comments[0].body).toBe("Older plan text");
});

// HERDRAPP-51: one scope; a refresh that answers after a newer one is dropped.
test("a refresh answering after a newer one is dropped; the newer rows stay", async () => {
  const held: (() => void)[] = [];
  let first = true;
  const newer = [{ ...rows[1], id: "u70", identifier: "INFRA-1", runs: [] }];
  const api = fakeApi({
    listOpen: () => {
      if (!first) return Promise.resolve(newer);
      first = false;
      return new Promise((ok) => held.push(() => ok(rows.map((r) => ({ ...r, runs: [] })))));
    },
  });
  let clock = NOW;
  const store = createStore(api, { now: () => clock });
  const old = store.load();
  await new Promise((r) => setTimeout(r, 0));
  await store.refresh();
  const loadedAt = store.updated;
  clock += 60000;
  for (const go of held) go();
  await old;
  expect(store.records().map((r: any) => r.id)).toEqual(["INFRA-1"]);
  expect(store.updated).toBe(loadedAt);
  expect(store.loading).toBe(false);
});

test("a record carries its project; myRuns() counts every project, oldest first", async () => {
  const mine = (min: number) => [
    { uuid: `r${min}`, started_at: (NOW - min * 60000) / 1000, state: "running", owner: "u-me" },
  ];
  const api = fakeApi({
    currentUser,
    // u49 is closed: its open run does not count
    listRuns: async () =>
      new Map([
        ["u41", details.u41.runs],
        ["u61", mine(90)],
        ["u62", mine(5)],
        ["u49", mine(200)],
      ]),
    listOpen: async () => rows.map((r, i) => ({ ...r, project: i % 2 ? "p2" : "p1", runs: [] })),
  });
  const store = createStore(api, { now: () => NOW });
  await store.load();
  expect(store.byId("SHOP-41").project).toBe("p1");
  expect(store.byId("SHOP-56").project).toBe("p2");
  expect(store.myRuns()).toEqual({ count: 3, ids: ["SHOP-61", "SHOP-41", "SHOP-62"] });
  expect(store.byId("SHOP-49").runOwners).toEqual([]);
});

// HERDRAPP-23: the workspace catalog (labels, types) loads with the tickets, apart from them.
test("a refresh reads each workspace's catalog with the tickets and keeps it", async () => {
  const api = fakeApi({
    listCatalog: async (w: string) => {
      api.calls.push(`catalog ${w}`);
      return w === "w1"
        ? { labels: ["auto", "idea"], types: ["bug"] }
        : { labels: ["ops"], types: ["spike"], names: { "l-ops": "ops" } };
    },
  });
  const store = createStore(api, { now: () => NOW, workspaces: async () => ["w1", "w2"] });
  expect(store.catalogFor(["w1"])).toBeNull();
  await store.load();
  await store.catalogRead;
  expect(api.calls).toEqual(["list", "runs", "catalog w1", "catalog w2"]);
  // AC5: the menus offer the union of the workspaces
  expect(store.catalogFor(["w1", "w2"])).toEqual({
    labels: ["auto", "idea", "ops"],
    types: ["bug", "spike"],
    names: { "l-ops": "ops" },
    error: null,
  });
  expect(store.catalogFor(["w1"])).toEqual({
    labels: ["auto", "idea"],
    types: ["bug"],
    names: {},
    error: null,
  });
});

test("a failing catalog read keeps its error and leaves the tickets loading", async () => {
  const api = fakeApi({
    listCatalog: async () => {
      throw new Error("HTTP 403");
    },
  });
  const store = createStore(api, { now: () => NOW, workspaces: () => ["w1"] });
  await store.load();
  await store.catalogRead;
  expect(store.error).toBeNull();
  expect(store.records().length).toBe(6);
  const c = store.catalogFor(["w1"]);
  expect(c.labels).toEqual([]);
  expect(c.types).toEqual([]);
  expect(c.error.message).toBe("HTTP 403");
});

test("an older catalog read of a workspace landing after a newer one is dropped", async () => {
  const gates: (() => void)[] = [];
  let n = 0;
  const api = fakeApi({
    listCatalog: async () => {
      const mine = ++n;
      await new Promise<void>((r) => gates.push(r));
      return { labels: [`read ${mine}`], types: [] };
    },
  });
  const store = createStore(api, { now: () => NOW, workspaces: () => ["w1"] });
  await store.load();
  const first = store.catalogRead;
  await store.refresh();
  await new Promise((r) => setTimeout(r, 0));
  gates[1]();
  await store.catalogRead;
  expect(store.catalogFor(["w1"]).labels).toEqual(["read 2"]);
  gates[0]();
  await first;
  expect(store.catalogFor(["w1"]).labels).toEqual(["read 2"]);
});
test("a slow catalog read holds back neither the tickets nor the views", async () => {
  let release = () => {};
  const landed: string[] = [];
  const api = fakeApi({
    listCatalog: async () => {
      await new Promise<void>((r) => (release = r));
      return { labels: ["auto"], types: [], names: { "l-auto": "auto" } };
    },
    listOpen: async () => [{ ...rows[1], labels: [], unnamed: { labels: ["l-auto"], type: null } }],
  });
  const store = createStore(api, {
    now: () => NOW,
    workspaces: () => ["w1"],
    onCatalog: () => landed.push("catalog"),
  });
  const before = version();
  const loaded = await Promise.race([
    store.load().then(() => "loaded"),
    new Promise((r) => setTimeout(() => r("held back"), 50)),
  ]);
  expect(loaded).toBe("loaded");
  const read = version();
  expect(read).toBeGreaterThan(before + 1);
  expect(store.records()[0].labels).toEqual([]);
  release();
  await store.catalogRead;
  expect(version()).toBeGreaterThan(read);
  expect(landed).toEqual(["catalog"]);
  expect(store.records()[0].labels).toEqual(["auto"]);
});

test("a failed catalog read keeps the project's last good catalog", async () => {
  let fail = false;
  const api = fakeApi({
    listCatalog: async () => {
      if (fail) throw new Error("HTTP 502");
      return { labels: ["auto"], types: ["bug"], names: { l1: "auto" } };
    },
  });
  const store = createStore(api, { now: () => NOW, workspaces: () => ["w1"] });
  await store.load();
  await store.catalogRead;
  fail = true;
  await store.refresh();
  await store.catalogRead;
  expect(store.catalogFor(["w1"])).toEqual({
    labels: ["auto"],
    types: ["bug"],
    names: { l1: "auto" },
    error: null,
  });
});

test("a catalog landing after a panel read names the cached detail's terms too", async () => {
  let release = () => {};
  const api = fakeApi({
    listCatalog: async () => {
      await new Promise<void>((r) => (release = r));
      return { labels: ["auto"], types: ["bug"], names: { "l-auto": "auto", "t-bug": "bug" } };
    },
    readTicket: async () => ({
      ...rows[1],
      labels: [],
      type: null,
      unnamed: { labels: ["l-auto"], type: "t-bug" },
      comments: [],
      runs: [],
    }),
  });
  const store = createStore(api, { now: () => NOW, workspaces: () => ["w1"] });
  await store.load();
  await store.ticket(rows[1].id);
  expect(store.cached(rows[1].id).ticket.labels).toEqual([]);
  release();
  await store.catalogRead;
  expect(store.cached(rows[1].id).ticket.labels).toEqual(["auto"]);
  expect(store.cached(rows[1].id).ticket.type).toBe("bug");
});

// A ticket outside the list (closed, or never listed) opened before shows its detail at once again.
test("a detail read for a ticket outside the list is cached under its identifier", async () => {
  const api = fakeApi({
    readTicket: async (id: string) => {
      api.calls.push(`read ${id}`);
      return { id: "u18", identifier: "SHOP-18", title: "Closed one", runs: [], comments: [] };
    },
  });
  const store = createStore(api, { now: () => NOW });
  await store.load();
  expect(store.cached("SHOP-18")).toBeNull();
  await store.ticket("SHOP-18");
  expect(store.cached("SHOP-18")?.ticket.title).toBe("Closed one");
  expect(store.cached("u18")?.ticket.identifier).toBe("SHOP-18");
});

// With two open runs the list and the panel show the same one, the newest, in any read order.
test("the active run is the newest open run, whatever order the runs come in", async () => {
  const older = { uuid: "zz", state: "running", started_at: 100, closed: false };
  const newer = { uuid: "aa", state: "running", started_at: 200, closed: false };
  const done = { uuid: "mm", state: "done", started_at: 300, closed: true };
  expect(activeRun([older, newer, done])?.uuid).toBe("aa");
  expect(activeRun([newer, older, done])?.uuid).toBe("aa");
  expect(activeRun([done])).toBeNull();
});

// --- One ticket read on its own --------------------------------------------------------------

const settle = () => new Promise((r) => setTimeout(r, 0));

/** An api whose lists and ticket reads stay open until the test answers them, in the order asked. */
function heldApi(over: any = {}) {
  type Held = { args: any[]; ok: (v: any) => void; no: (e: unknown) => void };
  const lists: Held[] = [];
  const reads: Held[] = [];
  const hold =
    (into: Held[]) =>
    (...args: any[]) =>
      new Promise((ok, no) => into.push({ args, ok, no }));
  return {
    lists,
    reads,
    listOpen: hold(lists),
    listRuns: async () => new Map(Object.entries(details).map(([id, d]) => [id, d.runs])),
    readTicket: hold(reads),
    readBlocks: async () => [],
    currentUser,
    ...over,
  };
}

const changed = (min: number) => ago(min);
/** The listed rows, the first changed last: newest first, as the server sorts them. */
const listing = (over: Record<string, any> = {}) =>
  rows
    .filter((r) => !r.closed)
    .map((r, i) => ({ ...r, changed: changed(10 + i), runs: [], ...over[r.id] }));
/** A ticket as readTicket gives it. */
const answer = (id: string, over: any = {}) => ({
  ...(rows.find((r) => r.id === id) ?? { id, identifier: id.toUpperCase(), labels: [] }),
  changed: changed(1),
  description: "Text",
  comments: [],
  runs: details[id]?.runs ?? [],
  ...over,
});

/** A store over a held api whose first load has answered. */
async function loaded(options: any = {}, over: any = {}) {
  const api = heldApi(over);
  const store = createStore(api, { now: () => NOW, ...options });
  const load = store.load();
  await settle();
  api.lists[0].ok(listing());
  await load;
  return { api, store };
}
const ids = (store: any) => store.records().map((r: any) => r.id);
const run = (owner: string, closed = false) => ({
  uuid: "r9",
  state: closed ? "done" : "running",
  started_at: NOW / 1000,
  closed,
  owner,
});

test("one ticket read replaces its row, facts and runs, and no other", async () => {
  const { api, store } = await loaded();
  const others = store.records().filter((r: any) => r.id !== "SHOP-56");
  const read = store.ticket("SHOP-56");
  api.reads[0].ok(answer("u56", { state: "review", runs: [run("u-me")] }));
  await read;
  expect(store.byId("SHOP-56")).toMatchObject({ state: "review", since: NOW, runOwners: ["u-me"] });
  expect(store.byId("SHOP-56").run.uuid).toBe("r9");
  expect(store.myRuns().ids).toContain("SHOP-56");
  expect(store.records().filter((r: any) => r.id !== "SHOP-56")).toEqual(others);
  expect(store.tickets.find((t: any) => t.id === "u56")).not.toHaveProperty("comments");
  expect(store.tickets.find((t: any) => t.id === "u56")).not.toHaveProperty("description");
  expect(store.cached("SHOP-56").ticket.description).toBe("Text");
  expect(api.lists.length).toBe(1);
});

test("a new ticket joins the list; a closed one leaves it unless it is selected", async () => {
  let selected: string[] = [];
  const { api, store } = await loaded({ tabs: () => selected });
  const read = async (id: string, over: any) => {
    const p = store.ticket(id);
    api.reads.at(-1)?.ok(answer(id, over));
    await p;
  };
  await read("u70", { identifier: "SHOP-70", state: "plan", changed: changed(11.5) });
  expect(ids(store)).toEqual(["SHOP-41", "SHOP-56", "SHOP-70", "SHOP-60", "SHOP-61", "SHOP-62"]);
  await read("u61", { state: "plan", changed: changed(0) });
  expect(ids(store)[0]).toBe("SHOP-61");
  await read("u60", { state: "done", closed: true });
  expect(ids(store)).not.toContain("SHOP-60");
  expect(store.cached("SHOP-60").ticket.closed).toBe(true);
  selected = ["SHOP-62"];
  await read("u62", { state: "done", closed: true });
  expect(store.byId("SHOP-62").closed).toBe(true);
  await read("u49", { state: "done", closed: true });
  expect(ids(store)).not.toContain("SHOP-49");
});

test("a slow refresh does not undo a newer ticket read", async () => {
  const { api, store } = await loaded();
  const refresh = store.refresh();
  const reads = [store.ticket("SHOP-41"), store.ticket("SHOP-70"), store.ticket("SHOP-60")];
  api.reads[0].ok(answer("u41", { title: "new" }));
  api.reads[1].ok(answer("u70", { identifier: "SHOP-70", state: "plan" }));
  api.reads[2].ok(answer("u60", { state: "done", closed: true }));
  await Promise.all(reads);
  api.lists[1].ok(listing({ u41: { title: "old" }, u56: { title: "listed" } }));
  await refresh;
  expect(store.byId("SHOP-41").title).toBe("new");
  expect(store.byId("SHOP-56").title).toBe("listed");
  expect(ids(store)).toContain("SHOP-70");
  expect(ids(store)).not.toContain("SHOP-60");
});

test("a ticket read begun before a refresh does not undo it when it answers later", async () => {
  const { api, store } = await loaded();
  const read = store.ticket("SHOP-41");
  const gone = store.ticket("SHOP-60");
  const refresh = store.refresh();
  api.lists[1].ok(listing({ u41: { title: "listed" } }).filter((t) => t.id !== "u60"));
  await refresh;
  api.reads[0].ok(answer("u41", { title: "before" }));
  api.reads[1].ok(answer("u60"));
  await Promise.all([read, gone]);
  expect(store.byId("SHOP-41").title).toBe("listed");
  expect(ids(store)).not.toContain("SHOP-60");
  expect(store.isFresh("SHOP-41")).toBe(false);
});

test("requests for a ticket under way cause one more read", async () => {
  const { api, store } = await loaded();
  const [a, b, c] = [store.ticket("SHOP-41"), store.ticket("u41"), store.ticket("SHOP-41")];
  expect(api.reads.length).toBe(1);
  api.reads[0].ok(answer("u41", { title: "first" }));
  expect((await a).ticket.title).toBe("first");
  expect(api.reads.length).toBe(2);
  api.reads[1].ok(answer("u41", { title: "second" }));
  expect((await b).ticket.title).toBe("second");
  expect((await c).ticket.title).toBe("second");
  await settle();
  expect(api.reads.length).toBe(2);
  // over: the next request begins at once
  void store.ticket("SHOP-41");
  expect(api.reads.length).toBe(3);
});

test("a failed read still lets the request made during it read", async () => {
  const { api, store } = await loaded();
  const first = store.ticket("SHOP-41").catch((e: Error) => e.message);
  const second = store.ticket("SHOP-41");
  api.reads[0].no(new Error("HTTP 502"));
  expect(await first).toBe("HTTP 502");
  api.reads[1].ok(answer("u41", { title: "second" }));
  expect((await second).ticket.title).toBe("second");
  expect(store.failure()).toBeNull();
});

test("a read with the same content leaves rev alone", async () => {
  const { api, store } = await loaded();
  const read = async (over: any = {}) => {
    const p = store.ticket("SHOP-41");
    api.reads.at(-1)?.ok(answer("u41", over));
    await p;
    return store.rev("SHOP-41");
  };
  expect(store.rev("SHOP-41")).toBe(0);
  const first = await read();
  expect(first).toBeGreaterThan(0);
  expect(await read()).toBe(first);
  const second = await read({ title: "Other" });
  expect(second).toBeGreaterThan(first);
  expect(store.rev("u41")).toBe(second);
  expect(store.rev("SHOP-56")).toBe(0);
});

test("ensure gives a fresh detail without a read and joins a read under way", async () => {
  const { api, store } = await loaded();
  const [a, b] = [store.ensure("SHOP-41"), store.ensure("u41")];
  expect(api.reads.length).toBe(1);
  api.reads[0].ok(answer("u41"));
  expect(await a).toBe(await b);
  expect(store.isFresh("SHOP-41")).toBe(true);
  expect(await store.ensure("SHOP-41")).toBe(store.cached("SHOP-41"));
  expect(api.reads.length).toBe(1);
});

test("ensure does not take the answer of a read begun before a refresh", async () => {
  const { api, store } = await loaded();
  const old = store.ticket("SHOP-41");
  void store.refresh();
  const ensured = store.ensure("SHOP-41");
  api.reads[0].ok(answer("u41", { title: "before" }));
  await old;
  api.reads[1].ok(answer("u41", { title: "after" }));
  expect((await ensured).ticket.title).toBe("after");
  expect(store.isFresh("SHOP-41")).toBe(true);
});

test("after a refresh other details are not fresh but still cached", async () => {
  let selected: string[] = [];
  const { api, store } = await loaded({ tabs: () => selected });
  const first = [store.ticket("SHOP-41"), store.ticket("SHOP-56")];
  api.reads[0].ok(answer("u41"));
  api.reads[1].ok(answer("u56"));
  await Promise.all(first);
  selected = ["SHOP-41"];
  const before = store.epoch();
  const refresh = store.refresh();
  expect(store.epoch()).toBeGreaterThan(before);
  expect(store.isFresh("SHOP-41")).toBe(false);
  expect(store.isFresh("SHOP-56")).toBe(false);
  expect(store.cached("SHOP-56").ticket.identifier).toBe("SHOP-56");
  const shown = store.ensure("SHOP-41");
  expect(api.reads.length).toBe(3);
  api.reads[2].ok(answer("u41"));
  api.lists[1].ok(listing());
  await Promise.all([refresh, shown]);
  expect(store.isFresh("SHOP-41")).toBe(true);
  expect(api.reads.length).toBe(3);
});

test("a ticket read that never answers fails after 30 s and frees the ticket", async () => {
  let clock = NOW;
  const { api, store } = await loaded({ now: () => clock });
  const hung = store.ticket("SHOP-41").catch((e: any) => e);
  clock += 29_999;
  expect(store.expire()).toBe(false);
  expect(store.failure()).toBeNull();
  clock += 1;
  expect(store.expire()).toBe(true);
  expect(await hung).toMatchObject({ offline: true });
  expect(store.failure()).toMatchObject({ offline: true });
  expect(store.failure().message).toContain("SHOP-41");
  expect(store.expire()).toBe(false);
  const next = store.ticket("SHOP-41");
  expect(api.reads.length).toBe(2);
  api.reads[1].ok(answer("u41", { title: "new" }));
  await next;
  expect(store.failure()).toBeNull();
  // the expired read answers after all: the newer one stays
  api.reads[0].ok(answer("u41", { title: "late" }));
  await settle();
  expect(store.byId("SHOP-41").title).toBe("new");
  expect(store.cached("SHOP-41").ticket.title).toBe("new");
});

test("a request made during a read that never answers is read once that read is ended", async () => {
  let clock = NOW;
  const { api, store } = await loaded({ now: () => clock });
  const hung = store.ticket("SHOP-41").catch(() => "ended");
  clock += 20_000;
  const queued = store.ticket("SHOP-41");
  clock += 10_000;
  store.expire();
  expect(await hung).toBe("ended");
  expect(api.reads.length).toBe(2);
  // its own 30 s begin now
  clock += 29_000;
  expect(store.expire()).toBe(false);
  api.reads[1].ok(answer("u41", { title: "second" }));
  expect((await queued).ticket.title).toBe("second");
});

for (const [how, end] of [
  ["never answers", (_api: any, expire: () => void) => expire()],
  ["is refused", (api: any) => api.reads[0].no(new Error("HTTP 500"))],
] as const) {
  test(`a ticket read that ${how} is no failure once a newer refresh has landed`, async () => {
    let clock = NOW;
    const { api, store } = await loaded({ now: () => clock });
    const old = store.ticket("SHOP-41").catch((e: any) => e);
    const refresh = store.refresh();
    api.lists[1].ok(listing());
    await refresh;
    end(api, () => {
      clock += 30_000;
      store.expire();
    });
    expect(await old).toBeInstanceOf(Error);
    expect(store.failure()).toBeNull();
  });
}

test("a failed requested ticket keeps its row and is named by the failure until it is read or refreshed", async () => {
  const { api, store } = await loaded();
  const failing = async (id: string) => {
    const p = store.ticket(id).catch(() => null);
    api.reads.at(-1)?.no(new Error("HTTP 500"));
    await p;
  };
  await failing("SHOP-41");
  await failing("SHOP-56");
  expect(store.byId("SHOP-41").title).toBe(rows[0].title);
  expect(store.failure().message).toBe("SHOP-41: HTTP 500");
  expect(store.isFresh("SHOP-41")).toBe(false);
  const read = store.ticket("SHOP-41");
  api.reads.at(-1)?.ok(answer("u41"));
  await read;
  expect(store.failure().message).toBe("SHOP-56: HTTP 500");
  const refresh = store.refresh();
  api.lists[1].ok(listing());
  await refresh;
  expect(store.failure()).toBeNull();
  // a failed refresh is told before a ticket's
  store.fail("SHOP-41", new Error("no"));
  const failed = store.refresh();
  api.lists[2].no(new Error("list down"));
  await failed;
  expect(store.failure().message).toBe("list down");
});

test("a ticket of a workspace not read yet brings its catalog, also outside the list", async () => {
  const asked: string[][] = [];
  const { api, store } = await loaded(
    {
      workspacesOf: async (projects: string[]) => {
        asked.push(projects);
        return projects.includes("p2") ? ["w2"] : [];
      },
    },
    { listCatalog: async () => ({ labels: ["ops"], types: [], names: { "l-ops": "ops" } }) },
  );
  await store.catalogRead;
  const read = store.ticket("API-9");
  api.reads[0].ok(
    answer("u90", {
      identifier: "API-9",
      project: "p2",
      state: "done",
      closed: true,
      unnamed: { labels: ["l-ops"], type: null },
    }),
  );
  await read;
  await store.catalogRead;
  expect(asked.at(-1)).toEqual(["p2"]);
  expect(store.catalogFor(["w2"]).labels).toEqual(["ops"]);
  expect(store.cached("API-9").ticket.labels).toEqual(["ops"]);
});

test("a closed selected ticket is held after a refresh, whichever read answers first", async () => {
  for (const first of ["list", "ticket"]) {
    const api = heldApi();
    const store = createStore(api, { now: () => NOW, tabs: () => ["SHOP-49"] });
    const load = store.load();
    await settle();
    const steps = [
      () => api.lists[0].ok([...listing(), { ...rows[5], runs: [] }]),
      () => api.reads[0].ok(answer("u49")),
    ];
    for (const step of first === "list" ? steps : steps.reverse()) {
      step();
      await settle();
    }
    await load;
    expect(store.byId("SHOP-49")?.closed).toBe(true);
  }
});

// --- What blocks a ticket and what it blocks -------------------------------------------------

const rel = (uuid: string, identifier: string, state: string, title = identifier) => ({
  uuid,
  identifier,
  title,
  state,
});
/** A loaded store with SHOP-41 open: SHOP-56 blocks it, it blocks SHOP-60. `round` is what the next
 *  changes bring, `blocks` the answer of its searches. */
async function related(over: any = {}) {
  const asked: string[] = [];
  const reads: string[] = [];
  const world: any = {
    round: [],
    blocks: async (id: string) => (id === "u41" ? [rel("u60", "SHOP-60", "review")] : []),
  };
  const api = {
    listOpen: async () => listing(),
    listRuns: async () => new Map(),
    readTicket: async (named: string) => {
      const id = rows.find((r) => r.identifier === named)?.id ?? named;
      reads.push(id);
      const blockedBy = id === "u41" ? [rel("u56", "SHOP-56", "plan")] : [];
      return answer(id, { blockedBy, runs: [] });
    },
    readBlocks: (id: string) => {
      asked.push(id);
      return world.blocks(id);
    },
    changedTickets: async () => ({
      tickets: world.round,
      ended: new Map(),
      newest: { tickets: 1, runs: 1 },
    }),
    newestChange: async () => ({ tickets: 1, runs: 1 }),
    currentUser,
    ...over,
  };
  const store = createStore(api as any, { now: () => NOW, tabs: () => ["SHOP-41"] });
  await store.load();
  await store.ticket("SHOP-41");
  const begin = () => {
    asked.length = 0;
    reads.length = 0;
  };
  /** A round that brings these rows. */
  const brings = async (...rows: any[]) => {
    world.round = rows;
    await store.readChanges();
    await settle();
  };
  return { store, world, asked, reads, begin, brings };
}
/** SHOP-56 as the list has it: it blocks SHOP-41. SHOP-60 is blocked by it. */
const row56 = (o: any = {}) => ({ ...listing()[1], title: "SHOP-56", blockers: [], ...o });
const row60 = (o: any = {}) => ({ ...listing()[2], title: "SHOP-60", blockers: ["u41"], ...o });

test("only a ticket that is opened is asked what it blocks", async () => {
  const { store, asked, begin, brings } = await related();
  expect(new Set(asked)).toEqual(new Set(["u41"]));
  expect(store.cached("SHOP-41").ticket).toMatchObject({
    blocks: [{ identifier: "SHOP-60" }],
    blocksError: null,
  });
  begin();
  await store.peek("SHOP-41");
  await brings(row56(), row60());
  expect(asked).toEqual([]);
  await store.refresh(); // reads the open one anew, as it always did
  await settle();
  expect(asked).toEqual(["u41"]);
});

test("one not known by its uuid is asked about once it was read", async () => {
  const { store, asked, begin } = await related();
  begin();
  await store.ticket("u99");
  expect(asked).toEqual(["u99"]);
  expect(store.cached("U99").ticket.blocks).toEqual([]);
});

test("what it blocks could not be read: the ticket is read all the same", async () => {
  const { store, world } = await related();
  world.blocks = async () => {
    throw new Error("HTTP 500");
  };
  await store.ticket("SHOP-41");
  expect(store.cached("SHOP-41").ticket).toMatchObject({ title: rows[0].title, blocks: [] });
  expect(store.cached("SHOP-41").ticket.blocksError).toContain("HTTP 500");
  expect(store.failureOf("SHOP-41")).toBe(null);
  expect(store.isFresh("SHOP-41")).toBe(true);
});

test("a related ticket that changed has the open one read again, once", async () => {
  const { reads, begin, brings } = await related();
  await brings(row56(), row60());
  begin();
  await brings(row56(), row60()); // as they stand there
  expect(reads).toEqual([]);
  await brings(row56({ state: "done", closed: true }));
  expect(reads).toEqual(["u41"]);
});

test("a ticket that now names the open one, or no longer does, has it read again", async () => {
  const { reads, begin, brings } = await related();
  await brings(row56(), row60());
  begin();
  await brings({ ...listing()[3], blockers: ["u41"] });
  expect(reads).toEqual(["u41"]);
  begin();
  await brings(row60({ blockers: [] }));
  expect(reads).toEqual(["u41"]);
});

test("a related ticket that is deleted has the open one read again", async () => {
  const { store, reads, begin } = await related();
  begin();
  store.drop({ tickets: ["u61"] });
  expect(reads).toEqual([]);
  store.drop({ tickets: ["u60"] });
  await settle();
  expect(reads).toEqual(["u41"]);
});

test("a ticket opened before and left is read again when it is opened, not at once", async () => {
  const { store, reads, begin, brings } = await related();
  await store.ticket("SHOP-61");
  await brings(row56(), row60());
  store.cached("SHOP-61").ticket.blockedBy.push(rel("u56", "SHOP-56", "review"));
  begin();
  expect(store.isFresh("SHOP-61")).toBe(true);
  await brings(row56());
  expect(reads).toEqual([]);
  expect(store.isFresh("SHOP-61")).toBe(false);
  expect(store.isFresh("SHOP-41")).toBe(true);
});

/** A promise answered from outside. */
function held<T>() {
  let ok: (v: T) => void = () => {};
  const promise = new Promise<T>((r) => (ok = r));
  return { promise, ok };
}

test("a ticket does not wait for the search of what it blocks", async () => {
  const { store, world } = await related();
  const slow = held<any[]>();
  world.blocks = () => slow.promise;
  await store.ticket("SHOP-60"); // never opened before
  expect(store.cached("SHOP-60").ticket).toMatchObject({ title: rows[2].title, blocks: undefined });
  expect(store.isReading("SHOP-60")).toBe(false);
  slow.ok([rel("u41", "SHOP-41", "working")]);
  await settle();
  expect(store.cached("SHOP-60").ticket).toMatchObject({
    blocks: [{ identifier: "SHOP-41" }],
    blocksError: null,
  });
});

test("read again, it keeps what it blocked until the newest search answers; an older answer is dropped", async () => {
  const { store, world } = await related();
  await settle();
  const ids = () => store.cached("SHOP-41").ticket.blocks.map((b: any) => b.identifier);
  const [first, second] = [held<any[]>(), held<any[]>()];
  world.blocks = () => first.promise;
  await store.ticket("SHOP-41");
  world.blocks = () => second.promise;
  await store.ticket("SHOP-41");
  expect(ids()).toEqual(["SHOP-60"]);
  second.ok([rel("u61", "SHOP-61", "plan")]);
  await settle();
  first.ok([]);
  await settle();
  expect(ids()).toEqual(["SHOP-61"]);
});

test("a search of what it blocks that never answers has failed after the deadline; the ticket stands", async () => {
  let time = NOW;
  const api = {
    listOpen: async () => listing(),
    listRuns: async () => new Map(),
    readTicket: async () => answer("u41", { runs: [] }),
    readBlocks: () => new Promise(() => {}),
    currentUser,
  };
  const store = createStore(api as any, { now: () => time, tabs: () => [] });
  await store.load();
  await store.ticket("SHOP-41");
  time += 31_000;
  expect(store.expire()).toBe(true);
  expect(store.cached("SHOP-41").ticket.blocksError).toContain("what SHOP-41 blocks did not load");
  expect(store.failureOf("SHOP-41")).toBe(null);
  expect(store.expire()).toBe(false);
});
