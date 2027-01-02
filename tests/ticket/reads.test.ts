// What is read of tickets, runs and comments after a signal, after a change here and on Refresh:
// the window's tasks over the fake server, whose requests are counted.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { changeList } from "../fixtures/change-list";
import { activeSpace, backend, read, resetMod } from "../fixtures/shop";
import { cx, env, fetched, find, flush, load, mount, reset, texts } from "../harness";

const stale: any = await import("../../mods/bakers/core/stale.js");
const tickets: any = await import("../../mods/bakers/ticket/store.js");
const { findNode }: any = await import("../../mods/bakers/core/herdr.js");
const { get }: any = await import("../../mods/bakers/core/registry.js");
const { share, version }: any = await import("../../mods/bakers/core/signal.js");

const T = Date.parse("2026-12-31T10:00:00Z");
const iso = (s: number) => new Date(T + s * 1000).toISOString();
const run = (id: string, o: any = {}) => ({
  id,
  state: "running",
  agent: "claude",
  started_at: iso(0),
  closed: false,
  runner: "c1",
  changed: iso(0),
  ...o,
});
const ticket = (n: number, o: any = {}) => ({
  id: `w${n}`,
  identifier: `SHOP-${n}`,
  title: `Title ${n}`,
  state: "working",
  labels: [],
  changed: iso(0),
  ...o,
});
const comment = (id: string, s: number, o: any = {}) => ({
  id,
  type: "comment",
  author: "You",
  created: iso(s),
  body: `Body ${id}`,
  ...o,
});
const bodies = read as Record<string, any>;

beforeEach(() => {
  reset();
  resetMod();
});
afterEach(() => {
  for (const k of Object.keys(bodies)) if (k.startsWith("w")) delete bodies[k];
});

/** The server's tickets: a test changes the list between two reads. */
let server: any[];
/** The window with its tasks, the first load done; `selected` is in front. */
async function start(list: any[], selected: string | null = null, listed = false) {
  server = list;
  activeSpace();
  backend({ jsonapi: { tickets: server } });
  const names = listed ? changeList() : [];
  open(selected);
  for (const task of ["ticket.refresh", "shell.asked"]) void get("window.task", task).run(cx());
  await flush();
  env.calls.length = 0;
  return names;
}
/** The user has this ticket in front, or none. */
function open(id: string | null) {
  env.shared["bakers.front"] = null;
  findNode(env.layout, "center").active = id ? "detail-ticket" : "main";
  share("bakers.selected", id);
}
/** The window's tick, later than any gathering. */
const tick = async (ms = 1000) => {
  void stale.serve(Date.now() + ms);
  await flush();
};
const signalled = async () => {
  env.calls.length = 0;
  stale.written();
  await tick();
};
const shown = () =>
  tickets
    .getStore()
    .records()
    .map((r: any) => r.id)
    .sort();
const sent = () => fetched().filter((u) => /\/jsonapi\/bb_(ticket|run|comment|thread)\//.test(u));
/** Full lists: every open ticket. */
const lists = () => sent().filter((u) => u.includes("[path]=closed&"));
/** Full reads of one ticket. */
const wholes = (id: string) => sent().filter((u) => u.includes(`/bb_ticket/bb_ticket/${id}`));
const comments = () => sent().filter((u) => u.includes("/bb_comment/"));
const put = (n: number, o: any) =>
  Object.assign(
    server.find((t) => t.id === `w${n}`),
    o,
  );

test("a ticket created elsewhere shows after written(), and no list is read", async () => {
  await start([ticket(1)]);
  server.push(ticket(2, { changed: iso(100) }));
  await signalled();
  expect(shown()).toEqual(["SHOP-1", "SHOP-2"]);
  expect(lists()).toEqual([]);
  // the two questions, the row and its runs
  expect(sent()).toHaveLength(4);
});

test("a ticket closed elsewhere leaves the tree", async () => {
  await start([ticket(1), ticket(2)]);
  put(2, { state: "done", closed: true, changed: iso(100) });
  await signalled();
  expect(shown()).toEqual(["SHOP-1"]);
  expect(tickets.getStore().closedChanges().rows).toMatchObject([{ uuid: "w2", closed: true }]);
});

test("a ticket closed and opened again is back with its runs", async () => {
  await start([ticket(1), ticket(2, { runs: [run("r1")] })]);
  put(2, { state: "done", closed: true, changed: iso(100) });
  await signalled();
  put(2, { state: "working", closed: false, changed: iso(200) });
  await signalled();
  expect(shown()).toEqual(["SHOP-1", "SHOP-2"]);
  expect(tickets.getStore().byId("SHOP-2").run?.uuid).toBe("r1");
  expect(tickets.getStore().closedChanges().rows).toMatchObject([{ uuid: "w2", closed: false }]);
});

test("the selected ticket stays when it was closed, and is read in full", async () => {
  await start([ticket(1), ticket(2)], "SHOP-2");
  put(2, { state: "done", closed: true, changed: iso(100) });
  await signalled();
  expect(shown()).toEqual(["SHOP-1", "SHOP-2"]);
  expect(tickets.getStore().cached("SHOP-2").ticket.state).toBe("done");
  expect(wholes("w2")).toHaveLength(1);
});

test("only the changed rows are replaced, and My runs follows", async () => {
  await start([ticket(1), ticket(2)]);
  const [one] = tickets.getStore().tickets.filter((t: any) => t.id === "w1");
  put(2, { runs: [run("r1", { changed: iso(100) })] });
  await signalled();
  expect(tickets.getStore().tickets.find((t: any) => t.id === "w1")).toBe(one);
  expect(env.shared["bakers.myRuns"]).toMatchObject({ ids: ["SHOP-2"] });
});

test("a new comment on the open ticket comes alone", async () => {
  bodies.w1 = { comments: [comment("k1", 0)] };
  await start([ticket(1)], "SHOP-1");
  bodies.w1.comments.push(comment("k2", 100, { type: "plan" }));
  await signalled();
  expect(comments()).toHaveLength(1);
  expect(wholes("w1")).toEqual([]);
  const detail = tickets.getStore().cached("SHOP-1");
  expect(detail.comments.map((c: any) => [c.id, c.body])).toEqual([
    ["k1", "Body k1"],
    ["k2", "Body k2"],
  ]);
  expect(detail.ticket.comments).toEqual(detail.comments);
});

test("a heartbeat neither redraws nor reads the open ticket", async () => {
  const runs = ["r1", "r2", "r3"].map((id) => run(id, { state: "done", closed: true }));
  bodies.w1 = { comments: [comment("k1", 0)] };
  await start([ticket(1, { runs })], "SHOP-1");
  runs[1].changed = iso(100); // its lease was renewed
  runs.reverse();
  const before = version();
  const rev = tickets.getStore().rev("SHOP-1");
  await signalled();
  expect(sent().length).toBeGreaterThan(0);
  expect(version()).toBe(before);
  expect(tickets.getStore().rev("SHOP-1")).toBe(rev);
  expect(wholes("w1")).toEqual([]);
});

test("a refresh that answers after a round keeps the round's rows", async () => {
  await start([ticket(1), ticket(2), ticket(3)]);
  const store = tickets.getStore();
  const real = env.fetch;
  let release = () => {};
  const gate = new Promise<void>((ok) => {
    release = ok;
  });
  // the lists answer from now, but late
  env.fetch = async (url: string, o?: any) => {
    const answer = await real(url, o);
    if (decodeURIComponent(url).includes("[path]=closed&")) await gate;
    return answer;
  };
  const refresh = store.refresh();
  await flush(4);
  put(1, { title: "Newer", changed: iso(100) });
  put(2, { state: "done", closed: true, changed: iso(100) });
  await store.readChanges();
  release();
  await refresh;
  expect(store.byId("SHOP-1").title).toBe("Newer");
  expect(shown()).toEqual(["SHOP-1", "SHOP-3"]);
});

test("a failed round keeps the rows, shows the failure and asks from the same time next", async () => {
  await start([ticket(1)]);
  const real = env.fetch;
  env.fetch = (async () => new Response("down", { status: 500 })) as any;
  server.push(ticket(2, { changed: iso(100) }));
  await signalled();
  expect(shown()).toEqual(["SHOP-1"]);
  expect(tickets.loadError()?.message).toContain("500");
  const asked = sent();
  env.calls.length = 0;
  for (let s = 1; s <= 10; s++) await tick(s * 1000);
  expect(sent()).toEqual([]);
  env.fetch = real;
  await signalled();
  expect(sent()).toEqual(expect.arrayContaining(asked));
  expect(shown()).toEqual(["SHOP-1", "SHOP-2"]);
  expect(tickets.loadError()).toBeNull();
});

test("a round that never answers has failed after 30 s; the next good one clears it", async () => {
  await start([ticket(1)]);
  const real = env.fetch;
  env.fetch = () => new Promise(() => {});
  await signalled();
  expect(tickets.loadError()).toBeNull();
  await tick(32_000);
  expect(tickets.loadError()).toMatchObject({ offline: true });
  env.fetch = real;
  await signalled();
  expect(tickets.loadError()).toBeNull();
});

test("the open ticket's failed comments show with it and are not read in a loop", async () => {
  bodies.w1 = { comments: [comment("k1", 0)] };
  await start([ticket(1)], "SHOP-1");
  mount(await load("bakers/main.js"), { view: "ticket.context" });
  await flush();
  const real = env.fetch;
  env.fetch = (url: string, o?: any) =>
    url.includes("bb_comment")
      ? Promise.resolve(new Response("down", { status: 500 }))
      : real(url, o);
  await signalled();
  expect(tickets.getStore().failureOf("SHOP-1")?.message).toContain("500");
  expect(comments()).toHaveLength(1);
  for (let s = 1; s <= 5; s++) await tick(s * 1000);
  expect(comments()).toHaveLength(1);
  env.fetch = real;
  await signalled();
  expect(tickets.getStore().failureOf("SHOP-1")).toBeNull();
});

test("an entry gone from the server goes on Refresh only", async () => {
  await start([ticket(1), ticket(2)]);
  server.pop();
  await signalled();
  expect(shown()).toEqual(["SHOP-1", "SHOP-2"]);
  tickets.requestRefresh();
  await flush();
  expect(lists().length).toBeGreaterThan(0);
  expect(shown()).toEqual(["SHOP-1"]);
});

/** The panel on SHOP-1, with SHOP-2 read before it. */
async function twoRead() {
  bodies.w1 = { comments: [comment("k1", 0)] };
  bodies.w2 = { comments: [comment("k2", 0)] };
  await start([ticket(1), ticket(2)], "SHOP-2");
  mount(await load("bakers/main.js"), { view: "ticket.context" });
  await flush();
  open("SHOP-1");
  await flush();
}

test("a ticket that is not open is read when it is opened", async () => {
  await twoRead();
  put(2, { title: "Newer", changed: iso(100) });
  await signalled();
  expect(wholes("w2")).toEqual([]);
  expect(tickets.getStore().staleOf("SHOP-2")).toBe("all");
  env.calls.length = 0;
  open("SHOP-2");
  await flush();
  expect(wholes("w2")).toHaveLength(1);
  expect(tickets.getStore().staleOf("SHOP-2")).toBeNull();
  env.calls.length = 0;
  open("SHOP-1");
  await flush();
  open("SHOP-2");
  await flush();
  expect(wholes("w2")).toEqual([]);
});

test("one with nothing but new comments asks only for those", async () => {
  await twoRead();
  bodies.w2.comments.push(comment("k3", 100));
  await signalled();
  expect(comments()).toHaveLength(1); // the open ticket's
  env.calls.length = 0;
  open("SHOP-2");
  await flush();
  expect(comments()).toHaveLength(1);
  expect(wholes("w2")).toEqual([]);
  expect(
    tickets
      .getStore()
      .cached("SHOP-2")
      .comments.map((c: any) => c.id),
  ).toEqual(["k2", "k3"]);
});

test("comments not on screen are only marked, and read when the ticket is in front again", async () => {
  await twoRead();
  open(null);
  env.shared["bakers.selected"] = "SHOP-1"; // still selected, behind Herdr's terminals
  bodies.w1.comments.push(comment("k3", 100));
  await signalled();
  expect(comments()).toEqual([]);
  findNode(env.layout, "center").active = "detail-ticket";
  share("bakers.front", { front: "ticket", at: Date.now() });
  await flush();
  expect(comments()).toHaveLength(1);
  expect(tickets.getStore().cached("SHOP-1").comments).toHaveLength(2);
});

test("a stale ticket opened from an overlay is asked for once", async () => {
  await twoRead();
  put(2, { changed: iso(100) });
  bodies.w2.comments.push(comment("k3", 100));
  await signalled();
  env.calls.length = 0;
  env.props = { overlay: "o1" };
  open("SHOP-2");
  await flush();
  const at = version();
  env.props = {};
  get("window.task", "shell.asked"); // the status block takes what the overlay's call left
  const { takeWork }: any = await import("../../mods/bakers/core/signal.js");
  takeWork(cx());
  await flush();
  expect(wholes("w2")).toHaveLength(1);
  expect(version()).toBeLessThan(at + 10);
  const rest = version();
  await flush();
  expect(version()).toBe(rest);
});

test("a hanging read of the user's name does not fail the Refresh", async () => {
  await start([ticket(1)]);
  tickets.getStore().user = null;
  const real = env.fetch;
  env.fetch = (url: string, o?: any) =>
    /\/jsonapi\/?(\?|$)|\/user\/user/.test(url) ? new Promise(() => {}) : real(url, o);
  tickets.requestRefresh();
  await flush();
  expect(stale.refreshing()).toBe(false);
  await tick(31_000);
  expect(tickets.loadError()).toBeNull();
});

test("a signal during the start's load waits for it and reads no second list", async () => {
  activeSpace();
  server = [ticket(1)];
  backend({ jsonapi: { tickets: server } });
  const real = env.fetch;
  let release = () => {};
  const gate = new Promise<void>((ok) => {
    release = ok;
  });
  env.fetch = async (url: string, o?: any) => {
    await gate;
    return real(url, o);
  };
  void get("window.task", "ticket.refresh").run(cx());
  await flush(4);
  stale.written();
  await tick();
  release();
  await flush();
  expect(lists()).toHaveLength(1);
  expect(tickets.getStore().loading).toBe(false);
});

test("selection, filter and unfolded projects stay after Refresh", async () => {
  await start([ticket(1), ticket(2)], "SHOP-1");
  const { setFilter, currentFilter }: any = await import("../../mods/bakers/ticket/filter.js");
  env.shared["bakers.unfolded"] = ["p1"];
  setFilter({ state: "working" });
  const filter = structuredClone(currentFilter());
  const copy = mount(await load("bakers/main.js"), { view: "ticket.tree" });
  await flush();
  tickets.requestRefresh();
  await flush();
  expect(env.shared["bakers.selected"]).toBe("SHOP-1");
  expect(currentFilter()).toEqual(filter);
  expect(env.shared["bakers.unfolded"]).toEqual(["p1"]);
  expect(texts(find(copy.render(), "tree-rows"))).toContain("SHOP-2");
});

test("Recently closed takes a ticket closed elsewhere without reading its page again", async () => {
  await start([ticket(1), ticket(2), ticket(3, { state: "done", closed: true })]);
  const { setFilter }: any = await import("../../mods/bakers/ticket/filter.js");
  setFilter({ states: ["closed"], project: "p1" });
  env.shared["bakers.unfolded"] = ["p1"];
  const copy = mount(await load("bakers/main.js"), { view: "ticket.tree" });
  await flush();
  const has = () => texts(find(copy.render(), "tree-rows")).filter((t) => t.startsWith("SHOP-"));
  expect(has()).toEqual(["SHOP-3"]);
  put(2, { state: "done", closed: true, changed: iso(100) });
  await signalled();
  expect(has().sort()).toEqual(["SHOP-2", "SHOP-3"]);
  expect(sent().filter((u) => u.includes("sort=-closed_date"))).toEqual([]);
});

test("100 ticks with nothing noted send no request", async () => {
  await start([ticket(1, { runs: [run("r1")] })], "SHOP-1");
  for (let i = 1; i <= 100; i++) {
    void stale.serve(Date.now() + i * 250);
    await flush(1);
  }
  expect(fetched()).toEqual([]);
});

test("an older read of the open ticket that answers last keeps the newer comments", async () => {
  bodies.w1 = { comments: [comment("c1", 0)] };
  await start([ticket(1)], "SHOP-1");
  await tick();
  const real = env.fetch;
  const held: (() => void)[] = [];
  // the server answers with what it knew when it was asked
  env.fetch = async (url: string, o?: any) => {
    const answer = await real(url, o);
    await new Promise<void>((ok) => held.push(ok));
    return answer;
  };
  stale.invalidate("tickets", "SHOP-1");
  await tick(0);
  env.fetch = real;
  bodies.w1 = { comments: [comment("c1", 0), comment("c2", 200)] };
  await signalled();
  const ids = () =>
    tickets
      .getStore()
      .cached("SHOP-1")
      .comments.map((c: any) => c.id);
  expect(ids()).toEqual(["c1", "c2"]);
  while (held.length) {
    for (const ok of held.splice(0)) ok();
    await flush();
  }
  expect(ids()).toEqual(["c1", "c2"]);
});

test("the selected ticket closed and opened again is no closed one any more", async () => {
  await start([ticket(1), ticket(2)], "SHOP-2");
  put(2, { state: "done", closed: true, changed: iso(100) });
  await signalled();
  expect(tickets.getStore().closedChanges().rows).toMatchObject([{ uuid: "w2", closed: true }]);
  put(2, { state: "working", closed: false, changed: iso(200) });
  await signalled();
  expect(tickets.getStore().closedChanges().rows).toMatchObject([{ uuid: "w2", closed: false }]);
});

test("failed comments are over with their ticket's own read: the tickets read beside them did not fail", async () => {
  bodies.w1 = { comments: [comment("c1", 0)] };
  await start([ticket(1)], "SHOP-1");
  await tick();
  const real = env.fetch;
  let fail = () => {};
  env.fetch = async (url: string, o?: any) => {
    if (!url.includes("/bb_comment/")) return real(url, o);
    await new Promise<void>((ok) => {
      fail = ok;
    });
    return new Response("down", { status: 500 }) as any;
  };
  await signalled();
  fail(); // after the tickets have answered
  await flush();
  expect(tickets.getStore().failureOf("SHOP-1")).not.toBeNull();
  env.fetch = real;
  stale.invalidate("tickets", "SHOP-1"); // Retry in the ticket
  await tick();
  expect(tickets.getStore().failure()).toBeNull();
});

test("a ticket read on its own keeps its place among those that changed at the same time", async () => {
  await start([ticket(1), ticket(2), ticket(3)]);
  const order = () =>
    tickets
      .getStore()
      .records()
      .map((r: any) => r.id);
  const before = order();
  await tickets.getStore().ticket(before[0]);
  expect(order()).toEqual(before);
});

/** The window with the number of the server's list known; what is pushed is named from now on. */
async function startListed(list: any[], selected: string | null = null) {
  const names = await start(list, selected, true);
  await signalled();
  return names;
}
const mergeClosed = async (rows: any[]) => {
  const changes: any = await import("../../mods/bakers/ticket/changes.js");
  return changes.mergeClosed(rows, tickets.getStore().closedChanges().rows);
};

test("with the server's list only the named tickets and those of named runs are read", async () => {
  const names = await startListed([ticket(1), ticket(2), ticket(3, { runs: [run("r3")] })]);
  // moved to a project of yours: new here, but changed long ago
  server.push(ticket(4, { changed: iso(-9_000_000) }));
  put(3, { runs: [run("r3", { state: "done", closed: true })] });
  names.push(["bb_ticket", "w4", "added"], ["bb_run", "r3"]);
  await signalled();
  expect(shown()).toEqual(["SHOP-1", "SHOP-2", "SHOP-3", "SHOP-4"]);
  expect(tickets.getStore().byId("SHOP-3").run).toBeNull();
  expect(sent().filter((u) => u.includes("[path]=changed"))).toEqual([]);
  expect(comments()).toEqual([]);
});

test("a signal without a change sends nothing but the one question", async () => {
  await startListed([ticket(1)], "SHOP-1");
  await signalled();
  expect(sent()).toEqual([]);
});

test("a deleted ticket, run and comment go without a Refresh", async () => {
  bodies.w2 = { ...ticket(2), comments: [comment("c1", 1), comment("c2", 2)] };
  const two = ticket(2, { runs: [run("r1"), run("r2")] });
  const names = await startListed([ticket(1), two], "SHOP-2");
  const held = () => tickets.getStore().cached("SHOP-2");
  expect(held().comments.map((c: any) => c.id)).toEqual(["c1", "c2"]);
  names.push(
    ["bb_ticket", "w1", "deleted"],
    ["bb_comment", "c2", "deleted"],
    ["bb_run", "r2", "deleted"],
  );
  await signalled();
  expect(shown()).toEqual(["SHOP-2"]);
  expect(held().comments.map((c: any) => c.id)).toEqual(["c1"]);
  expect(held().ticket.comments).toHaveLength(1);
  expect(tickets.getStore().tickets[0].runs.map((r: any) => r.uuid)).toEqual(["r1"]);
  expect(sent()).toEqual([]);
});

test("the open ticket that was deleted leaves the tree and says so", async () => {
  const names = await startListed([ticket(1), ticket(2)], "SHOP-2");
  server.splice(1, 1);
  names.push(["bb_ticket", "w2", "deleted"]);
  await signalled();
  expect(shown()).toEqual(["SHOP-1"]);
  expect(tickets.loadError()).not.toBeNull();
});

test("a closed ticket that was deleted leaves Recently closed", async () => {
  await start([ticket(1)]);
  tickets.getStore().drop({ tickets: ["w9"] });
  const kept = { uuid: "w8", closed: true };
  expect(await mergeClosed([{ uuid: "w9", closed: true }, kept])).toEqual([kept]);
});

test("a refresh that began before a ticket was deleted does not bring it back", async () => {
  await start([ticket(1), ticket(2)]);
  const refresh = tickets.getStore().refresh();
  tickets.getStore().drop({ tickets: ["w2"] });
  await refresh;
  expect(shown()).toEqual(["SHOP-1"]);
});

test("failed comments are named again by the next signal", async () => {
  bodies.w1 = { ...ticket(1), comments: [comment("c1", 1)] };
  const names = await startListed([ticket(1)], "SHOP-1");
  names.push(["bb_comment", "c2"]);
  bodies.w1.comments.push(comment("c2", 200));
  const real = env.fetch;
  env.fetch = async (url: string, o?: any) => {
    if (url.includes("/bb_comment/")) throw new Error("down");
    return real(url, o);
  };
  await signalled();
  expect(tickets.getStore().failureOf("SHOP-1")).not.toBeNull();
  env.fetch = real;
  await signalled();
  expect(tickets.getStore().failureOf("SHOP-1")).toBeNull();
  expect(tickets.getStore().cached("SHOP-1").comments).toHaveLength(2);
});

test("an offline failure is over with the next signal, also when nothing changed", async () => {
  await startListed([ticket(1)]);
  const [exec, fetch] = [env.exec, env.fetch];
  env.exec = async () => ({ code: 1, stdout: "", stderr: "down" });
  env.fetch = async () => {
    throw new Error("down");
  };
  await signalled();
  expect(tickets.loadError()).not.toBeNull();
  Object.assign(env, { exec, fetch });
  await signalled();
  expect(tickets.loadError()).toBeNull();
  expect(sent()).toEqual([]);
});

test("a comment written during the ticket's first read is read after it", async () => {
  bodies.w1 = { ...ticket(1), comments: [comment("c1", 1)] };
  const names = await startListed([ticket(1), ticket(2)], "SHOP-2");
  const real = env.fetch;
  let answer = () => {};
  const held = new Promise<void>((ok) => {
    answer = ok;
  });
  env.fetch = async (url: string, o?: any) => {
    const r = await real(url, o);
    const body = await r.json(); // as the server had it when it was asked
    if (!url.includes("[path]=changed")) await held;
    return { ...r, json: async () => body };
  };
  open("SHOP-1");
  void tickets.getStore().ticket("SHOP-1");
  await flush();
  bodies.w1.comments.push(comment("c2", 200));
  names.push(["bb_comment", "c2"]);
  await signalled();
  answer();
  await flush();
  expect(tickets.getStore().cached("SHOP-1").comments).toHaveLength(2);
});

/** Requests whose address holds `part` fail until the returned function is called. */
function breaking(part: string) {
  const real = env.fetch;
  env.fetch = (async (url: string, o?: any) =>
    url.includes(part) ? new Response("down", { status: 500 }) : real(url, o)) as any;
  return () => {
    env.fetch = real;
  };
}
/** Requests that answer with what the server has now, but only once the returned function is called. */
function holding(match: (url: string) => boolean = () => true) {
  const real = env.fetch;
  let release = () => {};
  const gate = new Promise<void>((ok) => {
    release = ok;
  });
  env.fetch = async (url: string, o?: any) => {
    const answer = await real(url, o);
    const body = await answer.json().catch(() => null); // an error has none
    if (match(decodeURIComponent(url))) await gate;
    return { ...answer, ok: answer.ok, status: answer.status, json: async () => body } as any;
  };
  return () => {
    env.fetch = real;
    release();
  };
}
const ONE = "/bb_ticket/bb_ticket/w1";

for (const listed of [false, true]) {
  const how = listed ? "with the server's list" : "by time";

  /** SHOP-1 is open, has changed, and its own read failed once. */
  const failedOnce = async () => {
    bodies.w1 = { comments: [comment("c1", 0)] };
    const names = await start([ticket(1)], "SHOP-1", listed);
    await signalled();
    const mend = breaking(ONE);
    put(1, { title: "Newer", state: "review", changed: iso(100) });
    names.push(["bb_ticket", "w1"]);
    await signalled();
    const store = tickets.getStore();
    expect(store.byId("SHOP-1").title).toBe("Newer");
    expect(store.cached("SHOP-1").ticket.title).toBe("Title 1");
    expect(store.failureOf("SHOP-1")?.message).toContain("500");
    return { names, mend, store };
  };

  test(`the open ticket's failed read is made again once by the next signal, ${how}`, async () => {
    const { mend, store } = await failedOnce();
    mend();
    await signalled();
    expect(wholes("w1")).toHaveLength(1);
    expect(store.cached("SHOP-1").ticket).toMatchObject({ title: "Newer", state: "review" });
    expect(store.failureOf("SHOP-1")).toBeNull();
    await signalled();
    expect(wholes("w1")).toEqual([]);
  });

  test(`it is made once also when the ticket changed again, ${how}`, async () => {
    const { names, mend, store } = await failedOnce();
    mend();
    put(1, { title: "Newest", changed: iso(200) });
    names.push(["bb_ticket", "w1"]);
    await signalled();
    expect(wholes("w1")).toHaveLength(1);
    expect(store.cached("SHOP-1").ticket.title).toBe("Newest");
    expect(store.failureOf("SHOP-1")).toBeNull();
  });

  test(`the failure stays while the read fails, and nothing is sent without a signal, ${how}`, async () => {
    const { store } = await failedOnce();
    await signalled();
    expect(wholes("w1")).toHaveLength(1);
    expect(store.failureOf("SHOP-1")).not.toBeNull();
    env.calls.length = 0;
    for (let s = 1; s <= 10; s++) await tick(s * 1000);
    expect(sent()).toEqual([]);
    expect(store.isFresh("SHOP-1")).toBe(false);
  });

  test(`reading its comments alone does not end the failure of the whole ticket, ${how}`, async () => {
    const { store } = await failedOnce();
    await store.readComments("SHOP-1");
    expect(store.failureOf("SHOP-1")).not.toBeNull();
    const mend = breaking("/bb_comment/");
    await store.readComments("SHOP-1").catch(() => undefined);
    mend();
    await store.readComments("SHOP-1");
    expect(store.failureOf("SHOP-1")).not.toBeNull();
  });
}

test("the failed read is made again also while the ticket is not in front", async () => {
  bodies.w1 = { comments: [] };
  const names = await startListed([ticket(1)], "SHOP-1");
  const mend = breaking(ONE);
  put(1, { title: "Newer", changed: iso(100) });
  names.push(["bb_ticket", "w1"]);
  await signalled();
  mend();
  open(null);
  env.shared["bakers.selected"] = "SHOP-1"; // still selected, behind Herdr's terminals
  await signalled();
  expect(wholes("w1")).toHaveLength(1);
  expect(tickets.loadError()).toBeNull();
});

test("a deleted open ticket still says so after another signal", async () => {
  const names = await startListed([ticket(1), ticket(2)], "SHOP-2");
  server.splice(1, 1);
  names.push(["bb_ticket", "w2", "deleted"]);
  await signalled();
  for (let i = 0; i < 2; i++) {
    expect(tickets.loadError()?.message).toMatch(/SHOP-2.* does not exist/);
    await signalled();
  }
  expect(tickets.loadError()?.message).toMatch(/SHOP-2.* does not exist/);
});

test("a comment and a run deleted while their ticket is read stay gone", async () => {
  bodies.w1 = { comments: [comment("c1", 1), comment("c2", 2)] };
  const names = await startListed([ticket(1, { runs: [run("r1"), run("r2")] })], "SHOP-1");
  const release = holding((url) => !url.includes("[path]=changed"));
  const read = tickets.getStore().ticket("SHOP-1");
  await flush();
  names.push(["bb_comment", "c2", "deleted"], ["bb_run", "r2", "deleted"]);
  await signalled();
  release();
  await read;
  await flush();
  const { comments: left, runs, ticket: own } = tickets.getStore().cached("SHOP-1");
  expect(left.map((c: any) => c.id)).toEqual(["c1"]);
  expect(own.comments).toEqual(left);
  expect(runs.map((r: any) => r.uuid)).toEqual(["r1"]);
  expect(tickets.getStore().tickets[0].runs.map((r: any) => r.uuid)).toEqual(["r1"]);
});

test("a refresh that began before a run was deleted does not bring it back", async () => {
  await start([ticket(1, { runs: [run("r1"), run("r2")] })]);
  const release = holding();
  const refresh = tickets.getStore().refresh();
  await flush();
  tickets.getStore().drop({ runs: ["r2"] });
  release();
  await refresh;
  expect(tickets.getStore().tickets[0].runs.map((r: any) => r.uuid)).toEqual(["r1"]);
});

test("a ticket that changed during its first read is read again when it is opened", async () => {
  await start([ticket(1), ticket(2)], "SHOP-1");
  const store = tickets.getStore();
  const release = holding((url) => url.includes("/bb_ticket/bb_ticket/w2"));
  const first = store.ticket("SHOP-2");
  await flush();
  put(2, { title: "Newer", changed: iso(100) });
  await signalled();
  release();
  await first;
  expect(store.cached("SHOP-2").ticket.title).toBe("Title 2");
  expect(store.isFresh("SHOP-2")).toBe(false);
  env.calls.length = 0;
  await store.ensure("SHOP-2");
  expect(wholes("w2")).toHaveLength(1);
  expect(store.cached("SHOP-2").ticket.title).toBe("Newer");
  expect(store.isFresh("SHOP-2")).toBe(true);
});

test("a closed ticket's comments that became stale during its first read are read when it is opened", async () => {
  const closed = { state: "done", closed: true, changed: iso(-9_000_000) };
  await start([ticket(1), ticket(2, closed)], "SHOP-1");
  const store = tickets.getStore();
  const release = holding((url) => url.includes("SHOP-2"));
  const first = store.ticket("SHOP-2"); // known by its identifier only
  await flush();
  await signalled();
  release();
  await first;
  expect(store.staleOf("SHOP-2")).toBe("comments");
});

/** The ticket panel over SHOP-1, which is read; the next first read is SHOP-2's. */
async function panel(listed: boolean) {
  bodies.w1 = { comments: [comment("c1", 0)] };
  bodies.w2 = { comments: [comment("c2", 0)] };
  const names = await start([ticket(1), ticket(2)], "SHOP-1", listed);
  await signalled();
  mount(await load("bakers/main.js"), { view: "ticket.context" });
  await flush();
  return names;
}
/** How often the window still redraws, once what was under way has settled. */
const redraws = async () => {
  await flush();
  await flush();
  const before = version();
  await flush();
  return version() - before;
};
const TWO = "/bb_ticket/bb_ticket/w2";

// A panel that asks on every redraw, and is redrawn by asking, never rests: these hang then.
for (const listed of [false, true]) {
  const how = listed ? "with the server's list" : "by time";

  test(`a signal during the shown ticket's first read leaves the window at rest, ${how}`, async () => {
    const names = await panel(listed);
    const release = holding((url) => url.includes(TWO));
    open("SHOP-2");
    await flush();
    put(1, { title: "Newer", changed: iso(100) }); // the round redraws the window
    bodies.w2.comments.push(comment("c9", 100));
    names.push(["bb_ticket", "w1"], ["bb_comment", "c9"]);
    await signalled();
    expect(await redraws()).toBe(0);
    release();
    expect(await redraws()).toBe(0);
    expect(tickets.getStore().cached("SHOP-2").comments).toHaveLength(2);
    expect(tickets.getStore().staleOf("SHOP-2")).toBeNull();
  });

  test(`a first read that fails after a signal rests with its failure, ${how}`, async () => {
    const names = await panel(listed);
    const mend = breaking(TWO);
    const release = holding((url) => url.includes(TWO));
    open("SHOP-2");
    await flush();
    names.push(["bb_comment", "c9"]);
    await signalled();
    release();
    expect(await redraws()).toBe(0);
    expect(tickets.getStore().failureOf("SHOP-2")).not.toBeNull();
    env.calls.length = 0;
    await tick();
    expect(sent()).toEqual([]);
    mend();
  });
}

test("comments that fail while the whole ticket is read again keep their failure until they are read", async () => {
  bodies.w1 = { comments: [comment("c1", 0)] };
  const names = await startListed([ticket(1)], "SHOP-1");
  const store = tickets.getStore();
  const mend = breaking(ONE);
  await store.ticket("SHOP-1").catch(() => undefined);
  mend();
  const release = holding((url) => url.includes(ONE));
  const retry = store.ticket("SHOP-1"); // answers as it was before the new comment
  await flush();
  bodies.w1.comments.push(comment("c2", 100));
  names.push(["bb_comment", "c2"]);
  const mendComments = breaking("/bb_comment/");
  await signalled();
  mendComments();
  release();
  await retry;
  await flush();
  expect(store.cached("SHOP-1").comments).toHaveLength(1);
  expect(store.owed("SHOP-1")).toBeNull();
  expect(store.failureOf("SHOP-1")?.message).toContain("500");
  expect(tickets.loadError()?.message).toContain("500");
  expect(store.isFresh("SHOP-1")).toBe(false);
  await signalled();
  expect(store.cached("SHOP-1").comments).toHaveLength(2);
  expect(store.failureOf("SHOP-1")).toBeNull();
  expect(store.isFresh("SHOP-1")).toBe(true);
});

test("an open ticket whose first read failed and that is then deleted says so", async () => {
  const names = await startListed([ticket(1), ticket(2)], "SHOP-1");
  const store = tickets.getStore();
  const mend = breaking(TWO);
  open("SHOP-2");
  await store.ticket("SHOP-2").catch(() => undefined);
  mend();
  server.splice(1, 1);
  names.push(["bb_ticket", "w2", "deleted"]);
  for (let i = 0; i < 2; i++) {
    await signalled();
    expect(store.failureOf("SHOP-2")?.message).toMatch(/SHOP-2.* does not exist/);
  }
});

test("comments asked for before one was deleted do not bring it back after a Refresh", async () => {
  bodies.w2 = { comments: [comment("c1", 0), comment("c2", 1)] };
  await start([ticket(1), ticket(2)], "SHOP-1");
  const store = tickets.getStore();
  await store.ticket("SHOP-2");
  const release = holding((url) => url.includes("/bb_comment/"));
  const late = store.readComments("SHOP-2");
  await flush();
  store.drop({ comments: ["c2"] });
  await store.refresh();
  release();
  await late;
  expect(store.cached("SHOP-2").comments.map((c: any) => c.id)).toEqual(["c1"]);
});

/** A run that has ended, its newest change `s` seconds after the start. */
const done = (id: string, s = 0, o: any = {}) =>
  run(id, { state: "done", closed: true, changed: iso(s), ended_at: iso(s), ...o });

// Lists and rounds read the active runs only; an open ticket has all of its own.
for (const listed of [false, true]) {
  const how = listed ? "with the server's list" : "by time";

  /** The window, one signal later: with the list its number is known then. */
  const begin = async (list: any[], selected: string | null = null) => {
    const names = await start(list, selected, listed);
    await signalled();
    return { names, store: tickets.getStore() };
  };
  const has = (id: string) =>
    (tickets.getStore().cached(id)?.runs ?? []).map((r: any) => r.uuid).sort();

  test(`a run that ended leaves dot, number and My runs, ${how}`, async () => {
    const { names, store } = await begin([ticket(1, { runs: [run("r1")] })]);
    expect(store.byId("SHOP-1").run?.uuid).toBe("r1");
    expect(env.shared["bakers.myRuns"]).toMatchObject({ count: 1 });
    put(1, { runs: [done("r1", 100)] });
    names.push(["bb_run", "r1"]);
    await signalled();
    expect(store.byId("SHOP-1").run).toBeNull();
    expect(env.shared["bakers.myRuns"]).toMatchObject({ count: 0 });
    expect(lists()).toEqual([]);
  });

  test(`a run that starts shows without a Refresh, ${how}`, async () => {
    const { names, store } = await begin([ticket(1, { runs: [done("r1")] })]);
    expect(store.byId("SHOP-1").run).toBeNull();
    put(1, { runs: [done("r1"), run("r2", { state: "claimed", changed: iso(100) })] });
    names.push(["bb_run", "r2", "added"]);
    await signalled();
    expect(store.byId("SHOP-1").run?.uuid).toBe("r2");
    expect(env.shared["bakers.myRuns"]).toMatchObject({ count: 1 });
    expect(lists()).toEqual([]);
  });

  test(`a signal without a change does not read the open ticket with ended runs again, ${how}`, async () => {
    const runs = [done("r1"), done("r2"), run("r3")];
    const { names, store } = await begin([ticket(1, { runs })], "SHOP-1");
    const [rev, drawn] = [store.rev("SHOP-1"), version()];
    for (const id of ["r1", "r2", "r3"]) names.push(["bb_run", id]);
    await signalled();
    expect(sent().length).toBeGreaterThan(0);
    expect(wholes("w1")).toEqual([]);
    expect([store.rev("SHOP-1"), version()]).toEqual([rev, drawn]);
  });

  test(`the open ticket lists a run that began and ended between two signals, ${how}`, async () => {
    const { names } = await begin([ticket(1, { runs: [done("r1")] })], "SHOP-1");
    put(1, { runs: [done("r1"), done("r2", 100)] });
    names.push(["bb_run", "r2", "added"]);
    await signalled();
    expect(wholes("w1")).toHaveLength(1);
    expect(has("SHOP-1")).toEqual(["r1", "r2"]);
    names.push(["bb_run", "r2"]);
    await signalled();
    expect(wholes("w1")).toEqual([]);
  });

  test(`a run that begins and ends during the open ticket's first read is listed, ${how}`, async () => {
    const { names, store } = await begin([ticket(1), ticket(2)], "SHOP-2");
    const release = holding((url) => url.includes(ONE));
    open("SHOP-1");
    void store.ticket("SHOP-1");
    await flush();
    put(1, { runs: [done("r1", 100)] });
    names.push(["bb_run", "r1", "added"]);
    await signalled();
    expect(store.byId("SHOP-1").run).toBeNull();
    release();
    await flush();
    expect(wholes("w1")).toHaveLength(1);
    expect(has("SHOP-1")).toEqual(["r1"]);
    expect(store.byId("SHOP-1").run).toBeNull();
  });

  test(`an expired run that the server closes later gets its end time, ${how}`, async () => {
    const expired = { state: "expired" };
    const { names, store } = await begin([ticket(1, { runs: [run("r1", expired)] })], "SHOP-1");
    expect(store.cached("SHOP-1").runs).toMatchObject([{ closed: false, ended_at: null }]);
    put(1, { runs: [done("r1", 100, expired)] });
    names.push(["bb_run", "r1"]);
    await signalled();
    expect(wholes("w1")).toHaveLength(1);
    expect(store.cached("SHOP-1").runs).toMatchObject([{ closed: true, ended_at: iso(100) }]);
  });

  test(`a closed ticket with ended runs stays fresh when a round names it again, ${how}`, async () => {
    const closed = ticket(2, { state: "done", closed: true, runs: [done("r1"), done("r2")] });
    const { names, store } = await begin([ticket(1), closed], "SHOP-1");
    await store.ticket("SHOP-2");
    expect(shown()).toEqual(["SHOP-1"]);
    for (let i = 0; i < 2; i++) {
      names.push(["bb_run", "r1"], ["bb_ticket", "w2"]);
      await signalled();
      expect(sent().length).toBeGreaterThan(0);
      expect(store.staleOf("SHOP-2")).not.toBe("all");
    }
    expect(wholes("w2")).toEqual([]);
  });

  test(`opening and leaving a ticket with ended runs leaves its row alone, ${how}`, async () => {
    // the ended one began last
    const runs = [run("r1"), done("r2", 0, { started_at: iso(50) })];
    const { names, store } = await begin([ticket(1, { runs }), ticket(2)], "SHOP-2");
    const row = () => {
      const { run: its, since, runOwners } = store.byId("SHOP-1");
      return { run: its?.uuid, since, runOwners };
    };
    const before = row();
    expect(before).toEqual({ run: "r1", since: T, runOwners: ["u-me"] });
    open("SHOP-1");
    await store.ticket("SHOP-1");
    expect(has("SHOP-1")).toEqual(["r1", "r2"]);
    expect(row()).toEqual(before);
    names.push(["bb_run", "r1"]);
    await signalled();
    expect(row()).toEqual(before);
    open("SHOP-2");
    await signalled();
    expect(row()).toEqual(before);
  });
}
