// thread/watch: what is asked for when a thread's terminal starts, ends or its agent stops.
import { beforeEach, expect, test } from "bun:test";
import { resetMod } from "../fixtures/shop";
import { opened, read, reread, terminalOf, thread } from "../fixtures/threads";
import { env, flush, reset } from "../harness";

const { watchTask, lookAfter }: any = await import("../../mods/bakers/thread/watch.js");
const { define }: any = await import("../../mods/bakers/core/registry.js");
const stale: any = await import("../../mods/bakers/core/stale.js");
const { openStale }: any = await import("../../mods/bakers/thread/store.js");
const { findNode }: any = await import("../../mods/bakers/core/herdr.js");

let rounds: any[];
beforeEach(() => {
  reset();
  resetMod();
  rounds = [];
  define("reads", "spy", {
    types: ["spied"],
    onScreen: () => true,
    read: async (o: any) => void rounds.push(o),
  });
});

const T0 = 1_000_000;
/** The window's looks: the first stands for the five in which terminals are only remembered. Each
 *  tells whether the open project's threads were asked for. */
function looker() {
  const task = watchTask();
  let first = true;
  return async (ms: number) => {
    for (let i = first ? 5 : 1; i > 0; i--) await task.run(T0 + ms);
    first = false;
    const asked = stale.asked("threads", "p1");
    await stale.serve(Date.now() + 1000);
    await flush(4);
    return asked;
  };
}
const working = (id: string, address = "t7") => terminalOf(id, address, { status: "working" });

test("a thread's stop, also on a connected machine, asks for what changed", async () => {
  await read([thread("t1"), thread("t2")]);
  const look = looker();
  env.machines = [
    { name: null, layout: "ready" },
    { name: "vps", layout: "ready" },
  ];
  env.terminals = [working("t1"), working("t2", "vps/t8")];
  await look(0);
  rounds.length = 0;
  env.terminals = [working("t1"), terminalOf("t2", "vps/t8", { status: "blocked" })];
  expect(await look(1000)).toBe(false);
  expect(rounds).toEqual([{ full: false, types: ["spied"], changed: null }]);
  for (const ms of [2000, 4000, 11_000]) expect(await look(ms)).toBe(false);
  expect(rounds).toHaveLength(1);
});

test("a thread the server still shows running after its end is asked for after 3 s and 10 s, then never", async () => {
  await read([thread("t1")]);
  const look = looker();
  env.terminals = [working("t1")];
  await look(0);
  env.terminals = [];
  expect(await look(1000)).toBe(false);
  expect(rounds).toHaveLength(1);
  const asked = [];
  for (const ms of [2000, 3999, 4000, 5000, 10_999, 11_000, 12_000, 60_000])
    if (await look(ms)) asked.push(ms);
  expect(asked).toEqual([4000, 11_000]);
});

test("a start the server does not know of is asked for likewise", async () => {
  await read([thread("t1", "new")]);
  const look = looker();
  await look(0);
  env.terminals = [working("t1"), working("t9", "t8")];
  await look(1000);
  const asked = [];
  for (const ms of [4000, 5000, 11_000, 12_000]) if (await look(ms)) asked.push(ms);
  expect(asked).toEqual([4000, 11_000]);
});

test("none when the server agrees, nor without a project in front", async () => {
  await read([thread("t1"), thread("t2", "ended")]);
  const look = looker();
  env.terminals = [working("t2", "t8")];
  await look(0);
  env.terminals = [working("t1")]; // t2 ended, t1 started: both as the server says
  await look(1000);
  for (const ms of [4000, 11_000]) expect(await look(ms)).toBe(false);
  env.terminals = []; // t1 ends, the server disagrees, but Herdr's tabs are in front
  await look(20_000);
  env.shared["bakers.front"] = null;
  findNode(env.layout, "center").active = "main";
  for (const ms of [23_000, 30_000]) expect(await look(ms)).toBe(false);
});

test("a newer event of the thread replaces the older one's reads", async () => {
  await opened([thread("t1")]);
  await read([thread("t1")]);
  const look = looker();
  env.terminals = [working("t1")];
  await look(0);
  env.terminals = [];
  await look(1000);
  env.terminals = [working("t1", "t9")]; // open again
  await look(2000);
  for (const ms of [4000, 5000, 11_000, 12_000]) expect(await look(ms)).toBe(false);
});

/** When of these times, in ms after the start, the threads are asked for. */
async function askedAt(look: (ms: number) => Promise<boolean>, times: number[]) {
  const asked = [];
  for (const ms of times) if (await look(ms)) asked.push(ms);
  return asked;
}
const after = (id: string, kind: string) => lookAfter(id, kind, T0);
const TIMES = [1000, 3000, 4000, 10_000, 11_000, 30_000, 31_000, 60_000, 61_000, 120_000];
const withRun = (state: string, closed: boolean | undefined, id = "r1") => ({
  runs: [{ id, n: Number(id.slice(1)), state, closed, executor: "herdr-core" }],
});

test("a reopened thread that waits is asked for after 3, 10, 30 and 60 s, then never", async () => {
  await read([thread("t1", "waiting", withRun("cancelled", true))]);
  const look = looker();
  await look(0);
  after("t1", "reopened");
  expect(await askedAt(look, TIMES)).toEqual([3000, 10_000, 30_000, 60_000]);
});

test("a reopened thread that runs is asked for until its terminal is live here", async () => {
  await read([thread("t1", "running")]);
  const look = looker();
  await look(0);
  after("t1", "reopened");
  expect(await askedAt(look, [3000])).toEqual([3000]);
  env.terminals = [working("t1")];
  expect(await askedAt(look, [10_000, 30_000, 60_000])).toEqual([]);
});

test("a reopened thread that ended again with another run is asked for no more", async () => {
  const threads = [thread("t1", "ended", withRun("cancelled", true))];
  await read(threads);
  const look = looker();
  await look(0);
  after("t1", "reopened");
  // not yet listed as waiting: its old run says nothing
  expect(await askedAt(look, [3000])).toEqual([3000]);
  threads[0] = thread("t1", "ended", withRun("failed", true, "r2"));
  await reread();
  expect(await askedAt(look, [10_000, 30_000, 60_000])).toEqual([]);
});

test("a resolved thread is asked for after 3 s and 10 s while its run is not closed", async () => {
  await read([
    thread("open", "ended", withRun("cancelled", false)),
    thread("closed", "ended", withRun("cancelled", true)),
    thread("untold", "ended", withRun("cancelled", undefined)),
    thread("never", "ended", { runs: [] }),
  ]);
  const look = looker();
  await look(0);
  for (const id of ["closed", "untold", "never"]) after(id, "resolved");
  expect(await askedAt(look, TIMES)).toEqual([]);
  after("open", "resolved");
  expect(await askedAt(look, TIMES)).toEqual([3000, 10_000]);
});

test("after a terminal's end the run that is not closed yet is asked for too", async () => {
  await read([thread("t1", "ended", withRun("done", false))]);
  const look = looker();
  env.terminals = [working("t1")];
  await look(0);
  env.terminals = [];
  await look(1000);
  expect(await askedAt(look, [4000, 5000, 11_000, 12_000])).toEqual([4000, 11_000]);
});

test("a failure after a reopen that came while something else was in front is read on return", async () => {
  const threads = [thread("t1", "ended", withRun("cancelled", true))];
  await opened(threads);
  await read(threads);
  const look = looker();
  await look(0);
  after("t1", "reopened");
  const middle = findNode(env.layout, "center");
  const front = env.shared["bakers.front"];
  env.shared["bakers.front"] = null;
  middle.active = "main"; // Herdr's tabs
  threads[0] = thread("t1", "ended", withRun("failed", true, "r2"));
  expect(await askedAt(look, TIMES)).toEqual([]); // only what is on screen is read
  env.shared["bakers.front"] = front;
  middle.active = "detail-project";
  openStale();
  expect(stale.asked("threads", "p1")).toBe(true);
});
