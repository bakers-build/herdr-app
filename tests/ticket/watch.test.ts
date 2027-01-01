// The watcher: which ticket is read because a terminal of its run started, ended or stopped, and
// how often when the server does not agree yet.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { activeSpace, backend, live, resetMod } from "../fixtures/shop";
import { cx, env, fetched, flush, load, mount, reset } from "../harness";

const { watchTask }: any = await import("../../mods/bakers/ticket/watch.js");
const tickets: any = await import("../../mods/bakers/ticket/store.js");
const { define, get }: any = await import("../../mods/bakers/core/registry.js");
const stale: any = await import("../../mods/bakers/core/stale.js");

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

const T0 = 1_000_000;
const RUN = { id: "r1", state: "running", closed: false, runner: "c1" };

/** SHOP-1 (uuid t1) with these runs on the server, the store loaded, and what serves requests. */
async function served(runs: any[]) {
  activeSpace();
  const ticket = { id: "t1", identifier: "SHOP-1", title: "x", state: "working", runs };
  backend({ jsonapi: { tickets: [ticket] } });
  await tickets.ready();
  get("window.task", "shell.asked").run(cx());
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

test("a run that stops has its ticket read and the types asked, once per look", async () => {
  const { tick } = await served([]);
  const asked: any[] = [];
  define("reads", "spy", {
    types: ["spied"],
    onScreen: () => true,
    read: async (o: any) => void asked.push(o),
  });
  const look = async (ms: number) => {
    const n = await tick(ms);
    await stale.serve(Date.now() + 1000);
    return n;
  };
  env.terminals = [working("t1"), working("t2")];
  await look(0);
  expect(asked).toEqual([]);
  env.terminals = [live("t1", "SHOP-1", { status: "blocked" })]; // one stopped, one ended
  expect(await look(1000)).toBe(1);
  expect(asked).toEqual([{ full: false, types: ["spied"], changed: null }]);
  await look(2000);
  expect(asked).toHaveLength(1);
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
