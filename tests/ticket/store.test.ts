import { beforeEach, expect, test } from "bun:test";
import { reset } from "../harness";

const { createStore } = await import("../../mods/bakers/ticket/store.js");
const { deriveWhy, onMyRunner, runOwners } = await import("../../mods/bakers/ticket/rules.js");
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
    planComments: async () => {
      calls.push("plans");
      const plans = new Map<string, any[]>();
      for (const [id, d] of Object.entries(details)) {
        const list = (d.ticket.comments ?? []).filter((c: any) => c.type === "plan");
        if (list.length) plans.set(id, list);
      }
      return plans;
    },
    readTicket: async (id: string) => {
      calls.push(`read ${id}`);
      return { ...details[id].ticket, runs: details[id].runs };
    },
    ...over,
  };
  return api;
}

test("deriveWhy follows the needs-you table", () => {
  expect(deriveWhy({ state: "working", frozen: true, labels: ["Question"] }, [], [])).toBe(
    "Asked a question",
  );
  expect(deriveWhy({ state: "plan", frozen: false, labels: [] }, [{ type: "plan" }], [])).toBe(
    "Plan ready for approval",
  );
  expect(
    deriveWhy(
      { state: "plan", frozen: false, labels: [] },
      [{ type: "plan" }],
      [{ closed: false }],
    ),
  ).toBe(null);
  expect(deriveWhy({ state: "plan", frozen: false, labels: [] }, [], [])).toBe(null);
  expect(deriveWhy({ state: "review", frozen: false, labels: [] }, [], [])).toBe(
    "Ready for review",
  );
  expect(deriveWhy({ state: "working", frozen: true, labels: [] }, [], [])).toBe(null);
  expect(
    deriveWhy({ state: "done", closed: true, frozen: true, labels: ["Question"] }, [], []),
  ).toBe(null);
});

test("runOwners: whose runners the active runs of a ticket are on, each once", () => {
  expect(
    runOwners([
      { closed: false, owner: "a" },
      { closed: false, owner: "a" },
      { closed: true, owner: "b" },
      { closed: false, owner: null },
      { closed: false, owner: "c" },
    ]),
  ).toEqual(["a", "c"]);
  expect(runOwners([])).toEqual([]);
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

test("records carry the derived reason, its start and the active run", async () => {
  const store = createStore(fakeApi(), { now: () => NOW });
  await store.load();
  const byId = Object.fromEntries(store.records().map((r: any) => [r.id, r]));
  expect([byId["SHOP-41"].why, Math.round((NOW - byId["SHOP-41"].since) / 60000)]).toEqual([
    "Asked a question",
    35,
  ]);
  expect(byId["SHOP-41"].run).toMatchObject({ agent: "claude", state: "running" });
  expect([byId["SHOP-56"].why, Math.round((NOW - byId["SHOP-56"].since) / 60000)]).toEqual([
    "Plan ready for approval",
    12,
  ]);
  expect(byId["SHOP-60"].why).toBe("Ready for review");
  expect(byId["SHOP-61"].why).toBe(null);
  expect(byId["SHOP-49"]).toMatchObject({ closed: true, why: null });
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

test("a refresh is one list, one runs and one plan read over every project, no read per ticket", async () => {
  const api = fakeApi();
  const store = createStore(api, { now: () => NOW });
  await store.load();
  expect(api.calls).toEqual(["list", "runs", "plans"]);
});

test("a refresh asks for the open tickets together with the tickets of the open tabs", async () => {
  const api = fakeApi();
  const store = createStore(api, { now: () => NOW, tabs: () => ["SHOP-49", "SHOP-41"] });
  await store.load();
  expect(api.calls).toEqual(["list SHOP-49 SHOP-41", "runs SHOP-49 SHOP-41", "plans"]);
});

test("the runs read apart are joined to their tickets: active run, since and why as before", async () => {
  const store = createStore(fakeApi(), { now: () => NOW });
  await store.load();
  expect(store.tickets.find((t: any) => t.id === "u41").runs).toEqual(details.u41.runs);
  expect(store.tickets.find((t: any) => t.id === "u56").runs).toEqual([]);
  const r41 = store.byId("SHOP-41");
  expect(r41.run).toEqual(details.u41.runs[0]);
  expect(r41.since).toBe(NOW - 35 * 60000);
  expect(r41.runOwners).toEqual(["u-me"]);
  expect(store.byId("SHOP-60").run).toBeNull();
  expect(store.byId("SHOP-60").runOwners).toEqual([]);
  expect(store.byId("SHOP-60").why).toBe("Ready for review");
});

test("byId finds by identifier or uuid; onChange fires after refresh", async () => {
  const store = createStore(fakeApi(), { now: () => NOW });
  let fired = 0;
  store.onChange(() => fired++);
  await store.load();
  expect(store.byId("SHOP-41").uuid).toBe("u41");
  expect(store.byId("u41").id).toBe("SHOP-41");
  expect(fired).toBe(1);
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

test("ticket(id) returns the detail with why and agent", async () => {
  const store = createStore(fakeApi(), { now: () => NOW });
  await store.load();
  const d = await store.ticket("SHOP-41");
  expect(d.why).toBe("Asked a question");
  expect(d.ticket.type).toBe("bug");
  expect(d.runs.length).toBe(1);
  expect(d.since).toBe(NOW - 35 * 60000);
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
  let notified = 0;
  store.onChange(() => notified++);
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
  const before = notified;
  await store.refresh();
  expect(reads).toBe(2); // set: no more reads
  expect(notified).toBe(before + 1);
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

test("a record carries its project; myRuns() counts the chosen projects only, oldest first", async () => {
  const mine = (min: number) => [
    { uuid: `r${min}`, started_at: (NOW - min * 60000) / 1000, closed: false, owner: "u-me" },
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
  expect(store.myRuns(["p1"]).ids).toEqual(["SHOP-41", "SHOP-62"]);
  expect(store.myRuns(["p2"]).ids).toEqual(["SHOP-61"]);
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
  expect(api.calls).toEqual(["list", "runs", "plans", "catalog w1", "catalog w2"]);
  // AC5: the menus offer the union of the chosen projects' workspaces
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
test("a slow catalog read holds back neither the tickets nor the listeners", async () => {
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
  let fired = 0;
  store.onChange(() => fired++);
  const loaded = await Promise.race([
    store.load().then(() => "loaded"),
    new Promise((r) => setTimeout(() => r("held back"), 50)),
  ]);
  expect(loaded).toBe("loaded");
  expect(fired).toBe(1);
  expect(store.records()[0].labels).toEqual([]);
  release();
  await store.catalogRead;
  expect(fired).toBe(2);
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
  await store.enrich(rows[1].id, true);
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
  const { activeRun } = await import("../../mods/bakers/ticket/rules.js");
  const older = { uuid: "zz", state: "running", started_at: 100, closed: false };
  const newer = { uuid: "aa", state: "running", started_at: 200, closed: false };
  const done = { uuid: "mm", state: "done", started_at: 300, closed: true };
  expect(activeRun([older, newer, done])?.uuid).toBe("aa");
  expect(activeRun([newer, older, done])?.uuid).toBe("aa");
  expect(activeRun([done])).toBeNull();
});
