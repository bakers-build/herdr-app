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

/** The events of each look, one after the other. */
function looks(...list: { terminals: any[]; machines?: any[] }[]) {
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
  /** One tick at T0 + ms; the reads of the ticket it caused. */
  const tick = async (ms: number) => {
    env.calls.length = 0;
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

test("while a read has not answered no other is asked for", async () => {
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
