// The watcher: which ticket is read because a terminal of its run started, ended or stopped, and
// how often when the server does not agree yet.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { activeSpace, backend, live, resetMod } from "../fixtures/shop";
import { cx, env, fetched, flush, load, mount, reset } from "../harness";

const { observe, watchTask }: any = await import("../../mods/bakers/ticket/watch.js");
const tickets: any = await import("../../mods/bakers/ticket/store.js");
const { get }: any = await import("../../mods/bakers/core/registry.js");

beforeEach(() => {
  reset();
  resetMod();
});

afterEach(() => setSystemTime());

const working = (address: string, id = "SHOP-1") => live(address, id, { status: "working" });
const vps = (layout: string) => [
  { name: null, layout: "ready" },
  { name: "vps", layout },
];

/** The events of each look, one after the other; the first is taken 5 times, until a machine's
 *  terminals are no longer only remembered. */
function looks(...list: { terminals: any[]; machines?: any[] }[]) {
  const first = Array(4).fill(list[0]);
  const events = freshLooks(...first, ...list);
  expect(events.slice(0, 4).flat()).toEqual([]);
  return events.slice(4);
}

/** The events of each look from the window's very first on. */
function freshLooks(...list: { terminals: any[]; machines?: any[] }[]) {
  let seen: any = null;
  return list.map(({ terminals, machines = [] }) => {
    const looked = observe(seen, terminals, machines);
    seen = looked.seen;
    return looked.events.map((e: any) => `${e.ticket} ${e.kind}`);
  });
}

test("the first look only remembers the runs", () => {
  const terminals = [working("t1"), working("t2", "SHOP-2")];
  expect(looks({ terminals }, { terminals })).toEqual([[], []]);
});

test("a labelled terminal that appears started", () => {
  const terminals = [working("t1")];
  expect(looks({ terminals: [] }, { terminals }, { terminals })).toEqual([
    [],
    ["SHOP-1 started"],
    [],
  ]);
});

test("a terminal that goes or is finished ended, once", () => {
  const before = { terminals: [working("t1")] };
  for (const terminals of [[], [{ ...working("t1"), state: "finished" }]])
    expect(looks(before, { terminals }, { terminals: [] })).toEqual([[], ["SHOP-1 ended"], []]);
});

for (const status of ["blocked", "done", "idle", null])
  test(`working to ${status} stopped`, () => {
    const terminals = [live("t1", "SHOP-1", { status })];
    expect(looks({ terminals: [working("t1")] }, { terminals }, { terminals })).toEqual([
      [],
      ["SHOP-1 stopped"],
      [],
    ]);
  });

test("any other change of the status is no event", () => {
  const at = (status: string | null) => ({ terminals: [live("t1", "SHOP-1", { status })] });
  expect(looks(at("blocked"), at("working"))).toEqual([[], []]);
  expect(looks(at("done"), at("idle"))).toEqual([[], []]);
});

test("runs listed a moment after their machine became ready are only remembered", () => {
  const none = { terminals: [], machines: vps("ready") };
  const two = [working("t1"), working("vps/t2", "SHOP-2")];
  const all = { terminals: two, machines: vps("ready") };
  for (const late of [1, 4])
    expect(freshLooks(...Array(late).fill(none), all, all).flat()).toEqual([]);
  // from the sixth look on a run that appears started
  expect(freshLooks(...Array(5).fill(none), all).flat()).toEqual([
    "SHOP-1 started",
    "SHOP-2 started",
  ]);
});

test("each machine has its own first looks, counted only while it is ready", () => {
  const away = { terminals: [working("t1")], machines: vps("loading") };
  const none = { terminals: [working("t1")], machines: vps("ready") };
  const all = { terminals: [working("t1"), working("vps/t2", "SHOP-2")], machines: vps("ready") };
  expect(freshLooks(...Array(9).fill(away), none, all).flat()).toEqual([]);
  // back after a disconnect it is compared at once
  const back = freshLooks(...Array(5).fill(none), away, away, all);
  expect(back.flat()).toEqual(["SHOP-2 started"]);
});

test("a remembered run that ends or stops in the first looks is still told", () => {
  const run = { terminals: [working("t1"), working("t2", "SHOP-2")] };
  const waits = { terminals: [live("t1", "SHOP-1", { status: "blocked" })] };
  expect(freshLooks(run, waits)).toEqual([[], ["SHOP-1 stopped", "SHOP-2 ended"]]);
});

test("a machine that is ready for the first time only has its runs remembered", () => {
  const terminals = ["vps/t1", "vps/t2", "vps/t3"].map((a) => working(a));
  expect(
    looks(
      { terminals: [] },
      { terminals: [], machines: vps("loading") },
      { terminals, machines: vps("ready") },
    ),
  ).toEqual([[], [], []]);
});

test("a machine that comes back is compared with what was remembered of it", () => {
  const before = [working("vps/t1", "SHOP-1"), working("vps/t2", "SHOP-2")];
  const after = [working("vps/t2", "SHOP-2"), working("vps/t3", "SHOP-3")];
  expect(
    looks(
      { terminals: before, machines: vps("ready") },
      { terminals: [], machines: vps("unavailable") },
      { terminals: [], machines: [] },
      { terminals: after, machines: vps("ready") },
    ),
  ).toEqual([[], [], [], ["SHOP-1 ended", "SHOP-3 started"]]);
});

test("a machine first seen without a run has its next one started", () => {
  expect(
    looks(
      { terminals: [], machines: vps("ready") },
      { terminals: [working("vps/t1")], machines: vps("ready") },
    ),
  ).toEqual([[], ["SHOP-1 started"]]);
});

test("runs whose terminals go just before their machine turns are remembered as they were", () => {
  const run = {
    terminals: [working("vps/t1"), working("vps/t2", "SHOP-2")],
    machines: vps("ready"),
  };
  const gone = { terminals: [], machines: vps("ready") };
  const away = { terminals: [], machines: vps("unavailable") };
  const ended = ["SHOP-1 ended", "SHOP-2 ended"];
  for (const wait of [1, 5]) {
    const drop = [run, ...Array(wait).fill(gone), away, away];
    const quiet = Array(wait + 1).fill([]);
    expect(looks(...drop, run)).toEqual([[], ended, ...quiet, []]);
    // one of them ended meanwhile
    const back = { terminals: [working("vps/t1")], machines: vps("ready") };
    expect(looks(...drop, back)).toEqual([[], ended, ...quiet, ["SHOP-2 ended"]]);
  }
});

test("a run that ended on a machine that stays ready is forgotten after 5 more looks", () => {
  const run = { terminals: [working("vps/t1")], machines: vps("ready") };
  const gone = { terminals: [], machines: vps("ready") };
  const away = { terminals: [], machines: vps("unavailable") };
  expect(looks(run, ...Array(6).fill(gone), away, gone)).toEqual([
    [],
    ["SHOP-1 ended"],
    ...Array(7).fill([]),
  ]);
  // back while the machine stayed ready: a start, also within those looks
  expect(looks(run, gone, run)).toEqual([[], ["SHOP-1 ended"], ["SHOP-1 started"]]);
});

test("this computer counts as ready unless Herdr says otherwise", () => {
  const terminals = [working("t1")];
  const loading = [{ name: null, layout: "loading" }];
  expect(
    looks({ terminals: [], machines: loading }, { terminals, machines: vps("ready") }),
  ).toEqual([[], []]);
  expect(looks({ terminals }, { terminals: [], machines: loading }, { terminals })).toEqual([
    [],
    [],
    [],
  ]);
});

test("a shell or a terminal without a label is no run", () => {
  const terminals = [
    { address: "t1", state: "live", status: "working", labels: { "bakers.exec": "SHOP-1" } },
    { address: "t2", state: "live", status: "working" },
  ];
  expect(looks({ terminals: [] }, { terminals }, { terminals: [] })).toEqual([[], [], []]);
});

test("an address taken over by another ticket's run ended one and started the other", () => {
  expect(looks({ terminals: [working("t1")] }, { terminals: [working("t1", "SHOP-2")] })).toEqual([
    [],
    ["SHOP-1 ended", "SHOP-2 started"],
  ]);
});

const T0 = 1_000_000;
const RUN = { id: "r1", state: "running", closed: false, runner: "c1" };

/** SHOP-1 (uuid t1) with these runs on the server, the store loaded, and what serves requests. */
async function served(runs: any[]) {
  activeSpace();
  const ticket = { id: "t1", identifier: "SHOP-1", title: "x", state: "working", runs };
  backend({ jsonapi: { tickets: [ticket] } });
  await tickets.ready();
  get("window.task", "ticket.requested").run(cx());
  await flush();
  env.calls.length = 0;
  const task = watchTask();
  let first = true;
  /** One tick at T0 + ms; the reads of the ticket it caused. The first stands for the window's
   *  first five, in which terminals are only remembered. */
  const tick = async (ms: number) => {
    env.calls.length = 0;
    if (first) for (let i = 0; i < 4; i++) await task.run(T0 + ms);
    first = false;
    await task.run(T0 + ms);
    await flush();
    return reads();
  };
  return { ticket, tick };
}
const reads = () => fetched().filter((u) => u.includes("/bb_ticket/bb_ticket/t1")).length;
const refuse = () => {
  const serve = env.fetch;
  env.fetch = (async () => new Response("down", { status: 500 })) as any;
  return () => {
    env.fetch = serve;
  };
};

test("a run that ended but is still active is read again after 3 s and 10 s, then never", async () => {
  const { tick } = await served([RUN]);
  env.terminals = [working("t1")];
  expect(await tick(0)).toBe(0);
  env.terminals = [];
  expect(await tick(1000)).toBe(1);
  expect(await tick(2000)).toBe(0);
  expect(await tick(3999)).toBe(0);
  expect(await tick(4000)).toBe(1);
  expect(await tick(5000)).toBe(0);
  expect(await tick(10_999)).toBe(0);
  expect(await tick(11_000)).toBe(1);
  expect(await tick(12_000)).toBe(0);
  expect(await tick(61_000)).toBe(0);
});

test("a run that started without an active run is read again likewise", async () => {
  const { tick } = await served([]);
  await tick(0);
  env.terminals = [working("t1")];
  expect(await tick(1000)).toBe(1);
  expect(await tick(4000)).toBe(1);
  expect(await tick(11_000)).toBe(1);
  expect(await tick(61_000)).toBe(0);
});

test("an answer that agrees ends the reads, and My runs loses the ticket", async () => {
  const { ticket, tick } = await served([RUN]);
  env.terminals = [working("t1")];
  await tick(0);
  expect(tickets.getStore().myRuns().ids).toEqual(["SHOP-1"]);
  env.terminals = [];
  expect(await tick(1000)).toBe(1);
  expect(tickets.getStore().myRuns().ids).toEqual(["SHOP-1"]);
  ticket.runs = [{ ...RUN, state: "done", closed: true }];
  expect(await tick(4000)).toBe(1);
  expect(tickets.getStore().myRuns().ids).toEqual([]);
  expect(env.shared["bakers.myRuns"]).toMatchObject({ count: 0 });
  expect(await tick(11_000)).toBe(0);
});

test("an end is read once when the server agrees or another terminal of the ticket is live", async () => {
  const { ticket, tick } = await served([RUN]);
  // one is labelled with the uuid
  env.terminals = [working("t1"), working("t2", "t1")];
  await tick(0);
  env.terminals = [working("t2", "t1")];
  expect(await tick(1000)).toBe(1);
  expect(await tick(4000)).toBe(0);
  ticket.runs = [];
  env.terminals = [];
  expect(await tick(20_000)).toBe(1);
  expect(await tick(23_000)).toBe(0);
  expect(await tick(30_000)).toBe(0);
});

test("a newer event of the ticket replaces the older one's reads, whichever name its label holds", async () => {
  const { tick } = await served([RUN]);
  env.terminals = [working("t1")];
  await tick(0);
  env.terminals = [];
  expect(await tick(1000)).toBe(1);
  env.terminals = [working("t2", "t1")];
  expect(await tick(3000)).toBe(1); // started, and the server has an active run
  for (const ms of [4000, 6000, 11_000, 13_000]) expect(await tick(ms)).toBe(0);
});

test("several events of a ticket in one look read it once, a start deciding what is expected", async () => {
  const { tick } = await served([RUN]);
  env.terminals = [working("t1")];
  await tick(0);
  env.terminals = [working("t2", "t1")];
  expect(await tick(1000)).toBe(1);
  expect(await tick(4000)).toBe(0);
});

test("a run that stops working is read once", async () => {
  const { tick } = await served([]);
  env.terminals = [working("t1")];
  await tick(0);
  env.terminals = [live("t1", "SHOP-1", { status: "blocked" })];
  expect(await tick(1000)).toBe(1);
  expect(await tick(4000)).toBe(0);
  expect(await tick(11_000)).toBe(0);
});

test("a read still open after 3 s is not asked for again then", async () => {
  const { tick } = await served([RUN]);
  env.terminals = [working("t1")];
  await tick(0);
  const serve = env.fetch;
  let answer = () => {};
  const held = new Promise<void>((ok) => {
    answer = ok;
  });
  env.fetch = (async (url: string, o: any) => {
    await held;
    return serve(url, o);
  }) as any;
  env.terminals = [];
  expect(await tick(1000)).toBe(1);
  expect(await tick(4000)).toBe(0);
  env.calls.length = 0;
  answer();
  await flush();
  expect(reads()).toBe(0); // none was waiting behind it
  expect(await tick(5000)).toBe(0);
  expect(await tick(11_000)).toBe(1);
  expect(await tick(12_000)).toBe(0);
});

test("a read still open at the last moment is followed by exactly one more", async () => {
  const { ticket, tick } = await served([RUN]);
  env.terminals = [working("t1")];
  await tick(0);
  const serve = env.fetch;
  let answer = () => {};
  const held = new Promise<void>((ok) => {
    answer = ok;
  });
  // answers from before the run was closed, but late
  env.fetch = (async (url: string, o: any) => {
    const early = await serve(url, o);
    await held;
    return early;
  }) as any;
  env.terminals = [];
  expect(await tick(1000)).toBe(1);
  ticket.runs = [{ ...RUN, state: "done", closed: true }];
  for (const ms of [4000, 11_000, 12_000]) expect(await tick(ms)).toBe(0);
  env.fetch = serve;
  env.calls.length = 0;
  answer();
  await flush();
  expect(reads()).toBe(1);
  expect(tickets.getStore().myRuns().ids).toEqual([]);
  expect(env.shared["bakers.myRuns"]).toMatchObject({ count: 0 });
  expect(await tick(13_000)).toBe(0);
  expect(await tick(61_000)).toBe(0);
});

test("a disconnect whose terminals go first costs one read, and none on return", async () => {
  const { tick } = await served([RUN]);
  env.machines = vps("ready");
  env.terminals = [working("vps/t1")];
  await tick(0);
  env.terminals = [];
  expect(await tick(1000)).toBe(1);
  env.machines = vps("unavailable");
  for (const ms of [2000, 4000, 11_000, 12_000]) expect(await tick(ms)).toBe(0);
  env.machines = vps("ready");
  env.terminals = [working("vps/t1")];
  for (const ms of [13_000, 16_000, 23_000]) expect(await tick(ms)).toBe(0);
});

test("a run that ended while its machine was away is read on return", async () => {
  const { ticket, tick } = await served([RUN]);
  env.machines = vps("ready");
  env.terminals = [working("vps/t1")];
  await tick(0);
  env.terminals = [];
  expect(await tick(1000)).toBe(1);
  env.machines = vps("unavailable");
  expect(await tick(2000)).toBe(0);
  ticket.runs = [];
  expect(await tick(20_000)).toBe(0);
  env.machines = vps("ready");
  expect(await tick(21_000)).toBe(1);
  expect(tickets.getStore().myRuns().ids).toEqual([]);
  expect(await tick(24_000)).toBe(0);
});

test("a stop leaves a start's reads going, so a run the server lists late is held", async () => {
  const { ticket, tick } = await served([]);
  await tick(0);
  env.terminals = [working("t1")];
  expect(await tick(1000)).toBe(1);
  env.terminals = [live("t1", "SHOP-1", { status: "blocked" })];
  expect(await tick(2000)).toBe(1);
  ticket.runs = [RUN];
  expect(await tick(4000)).toBe(1);
  expect(tickets.getStore().myRuns().ids).toEqual(["SHOP-1"]);
  expect(await tick(11_000)).toBe(0);
});

test("an older terminal that ends leaves a newer one's start its reads", async () => {
  const { ticket, tick } = await served([]);
  env.terminals = [working("t1")];
  await tick(0);
  env.terminals = [working("t1"), working("t2")];
  expect(await tick(1000)).toBe(1);
  env.terminals = [working("t2")];
  expect(await tick(2000)).toBe(1);
  expect(await tick(4000)).toBe(1);
  expect(await tick(5000)).toBe(0);
  ticket.runs = [RUN];
  expect(await tick(11_000)).toBe(1);
  expect(tickets.getStore().myRuns().ids).toEqual(["SHOP-1"]);
  expect(await tick(12_000)).toBe(0);
});

test("a tick that comes late reads once for all that is due", async () => {
  const { tick } = await served([RUN]);
  env.terminals = [working("t1")];
  await tick(0);
  env.terminals = [];
  await tick(1000);
  expect(await tick(500_000)).toBe(1);
  expect(await tick(501_000)).toBe(0);
});

test("failed reads end after 10 s too", async () => {
  const { tick } = await served([]);
  await tick(0);
  refuse();
  env.terminals = [working("t1")];
  await tick(1000);
  expect(tickets.loadError()).not.toBeNull(); // the ticket is in the list
  expect(await tick(4000)).toBeGreaterThan(0);
  expect(await tick(11_000)).toBeGreaterThan(0);
  expect(await tick(12_000)).toBe(0);
  expect(await tick(61_000)).toBe(0);
});

test("a failed read of a ticket that is neither listed nor selected is not shown", async () => {
  const { tick } = await served([]);
  await tick(0);
  refuse();
  env.terminals = [working("t9", "OTHER-9")];
  await tick(1000);
  expect(tickets.getStore().failureOf("OTHER-9")).not.toBeNull();
  expect(tickets.loadError()).toBeNull();
  env.shared["bakers.selected"] = "OTHER-9";
  expect(tickets.loadError()?.message).toContain("OTHER-9");
});

test("the status block watches the runs once per second, by the clock", async () => {
  activeSpace();
  const ticket = { id: "t1", identifier: "SHOP-1", title: "x", state: "working", runs: [RUN] };
  backend({ jsonapi: { tickets: [ticket] } });
  env.terminals = [working("t7")];
  mount(await load("bakers/main.js"), { view: "shell.status" });
  await flush();
  const task = get("window.task", "ticket.watch");
  expect(task.every).toBe(1000);
  const tick = async () => {
    env.calls.length = 0;
    await task.run(cx()); // as the status block calls it
    await flush();
    return reads();
  };
  env.terminals = [];
  setSystemTime(new Date(T0));
  expect(await tick()).toBe(1);
  setSystemTime(new Date(T0 + 2999));
  expect(await tick()).toBe(0);
  setSystemTime(new Date(T0 + 3000));
  expect(await tick()).toBe(1);
});
