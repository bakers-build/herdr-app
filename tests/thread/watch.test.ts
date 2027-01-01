// thread/watch: what is asked for when a thread's terminal starts, ends or its agent stops.
import { beforeEach, expect, test } from "bun:test";
import { resetMod } from "../fixtures/shop";
import { opened, read, terminalOf, thread } from "../fixtures/threads";
import { env, flush, reset } from "../harness";

const { watchTask }: any = await import("../../mods/bakers/thread/watch.js");
const { define }: any = await import("../../mods/bakers/core/registry.js");
const stale: any = await import("../../mods/bakers/core/stale.js");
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
