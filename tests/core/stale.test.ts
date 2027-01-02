// core/stale: what is noted as stale, and when the modules read it.
import { afterAll, afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { cx, env, flush, reset } from "../harness";

const list: any = await import("../../mods/bakers/core/changes.js");

const stale: any = await import("../../mods/bakers/core/stale.js");
const registry: any = await import("../../mods/bakers/core/registry.js");
const signals: any = await import("../../mods/bakers/core/signal.js");
const { invalidate, serve, serveAsked } = stale;

const T0 = 1_000_000_000_000;
type Read = {
  o: { full: boolean; types: string[]; changed: any };
  ok: () => void;
  no: (e: Error) => void;
};

/** A module whose reads the test settles. */
function fake(id: string, types: string[]) {
  const m = {
    off: new Set<string>(),
    reads: [] as Read[],
    ones: [] as any[][],
    marked: [] as any[][],
    dropped: [] as any[],
    behind: [] as string[],
    failures: [] as string[],
    last: () => m.reads.at(-1) as Read,
  };
  registry.define("reads", id, {
    types,
    onScreen: (type: string) => !m.off.has(type),
    stale: (...args: any[]) => void m.marked.push(args),
    read: (o: any) => new Promise<void>((ok, no) => void m.reads.push({ o, ok, no })),
    one: async (...args: any[]) => void m.ones.push(args),
    drop: (gone: any) => void m.dropped.push(gone),
    behind: () => m.behind,
    failed: (e: any) => void m.failures.push(e.message),
  });
  return m;
}

let a: ReturnType<typeof fake>;
let b: ReturnType<typeof fake>;
beforeEach(() => {
  reset();
  registry._resetForTests();
  stale._resetForTests();
  list._resetForTests();
  signals._resetForTests();
  setSystemTime(new Date(T0));
  a = fake("a", ["x", "y"]);
  b = fake("b", ["z"]);
});
afterEach(() => setSystemTime());
afterAll(reset); // the registry as the mod fills it, for the files after this one

/** Serves at T0 + ms without waiting for the reads. */
const at = async (ms: number) => {
  setSystemTime(new Date(T0 + ms));
  void serve(T0 + ms);
  await flush(1);
};

test("three signals within 250 ms make one round", async () => {
  invalidate("x");
  invalidate("y");
  setSystemTime(new Date(T0 + 200));
  invalidate("x");
  await at(250);
  expect(a.reads.map((r) => r.o)).toEqual([{ full: false, types: ["x", "y"], changed: null }]);
  expect(b.reads).toEqual([]);
  a.last().ok();
  await at(600);
  expect(a.reads).toHaveLength(1);
});

test("nothing is begun before 250 ms", async () => {
  stale.written();
  await at(249);
  expect(a.reads).toEqual([]);
  await at(250);
  expect(a.reads).toHaveLength(1);
  expect(b.reads).toHaveLength(1);
});

test("a signal during a round makes one more, not two", async () => {
  invalidate("x");
  await at(250);
  invalidate("x");
  await at(400);
  invalidate("x");
  invalidate("y");
  await at(900);
  expect(a.reads).toHaveLength(1);
  a.last().ok();
  await flush(1);
  await at(1000);
  expect(a.reads.map((r) => r.o.types)).toEqual([["x"], ["x", "y"]]);
  a.last().ok();
  await flush(1);
  await at(5000);
  expect(a.reads).toHaveLength(2);
});

test("a type not on screen is marked stale and not read", async () => {
  b.off.add("z");
  a.off.add("y");
  stale.written();
  await at(250);
  expect(a.reads.map((r) => r.o.types)).toEqual([["x"]]);
  expect(a.marked).toEqual([["y", false]]);
  expect(b.reads).toEqual([]);
  expect(b.marked).toEqual([["z", false]]);
});

test("a type not on screen learns that the read was a full one", async () => {
  b.off.add("z");
  invalidate();
  await at(0);
  expect(b.marked).toEqual([["z", true]]);
});

test("an entry is read at once, also beside an open round", async () => {
  invalidate("x");
  await at(250);
  invalidate("x", "1");
  expect(stale.asked("x", "1")).toBe(true);
  await at(251);
  expect(a.ones).toEqual([["x", "1", { full: false }]]);
  expect(stale.asked("x", "1")).toBe(false);
  expect(a.reads).toHaveLength(1);
});

test("invalidate() reads at once over an open round and drops what waited", async () => {
  invalidate("x");
  await at(250);
  invalidate("y");
  invalidate();
  expect(stale.refreshing()).toBe(true);
  await at(251);
  expect(a.reads.map((r) => r.o)).toEqual([
    { full: false, types: ["x"], changed: null },
    { full: true, types: ["x", "y"], changed: null },
  ]);
  a.reads[0].no(new Error("late")); // the round overtaken: its end tells nothing
  a.reads[1].ok();
  b.last().ok();
  await flush(1);
  expect(a.failures).toEqual([]);
  expect(stale.refreshing()).toBe(false);
  await at(9000);
  expect(a.reads).toHaveLength(2);
});

test("an entry asked for with a full read learns of it", async () => {
  invalidate("x", "1");
  invalidate();
  await at(0);
  expect(a.reads).toHaveLength(1);
  expect(a.ones).toEqual([["x", "1", { full: true }]]);
});

test("a second invalidate() while a full read is noted or open adds none", async () => {
  invalidate();
  invalidate();
  await at(0);
  invalidate();
  await at(300);
  a.last().ok();
  b.last().ok();
  await flush(1);
  await at(600);
  expect(a.reads).toHaveLength(1);
  // over: the next one counts
  invalidate();
  await at(700);
  expect(a.reads).toHaveLength(2);
});

test("a signal while a full read is open makes a round afterwards", async () => {
  invalidate();
  await at(0);
  invalidate("x");
  await at(1000);
  expect(a.reads).toHaveLength(1);
  a.last().ok();
  b.last().ok();
  await flush(1);
  await at(1250);
  expect(a.reads.map((r) => r.o.full)).toEqual([true, false]);
});

test("a round without an answer for 30 s has failed, once, and the next is served", async () => {
  stale.written();
  await at(250);
  b.last().ok();
  invalidate("x");
  await at(30_249);
  expect(a.failures).toEqual([]);
  expect(a.reads).toHaveLength(1);
  await at(30_250);
  expect(a.failures).toHaveLength(1);
  expect(a.failures[0]).toContain("30 s");
  expect(b.failures).toEqual([]);
  expect(a.reads).toHaveLength(2);
  a.reads[0].no(new Error("late"));
  await at(30_500);
  expect(a.failures).toHaveLength(1);
});

test("the promise of a round ends at its deadline", async () => {
  invalidate("x");
  let over = false;
  setSystemTime(new Date(T0 + 250));
  void serve(T0 + 250).then(() => {
    over = true;
  });
  await flush(2);
  expect(over).toBe(false);
  await at(30_250);
  expect(over).toBe(true);
});

test("a failed read is not begun again without a new call", async () => {
  invalidate("x");
  await at(250);
  a.last().no(new Error("down"));
  await flush(1);
  expect(a.failures).toEqual(["down"]);
  for (let s = 1; s <= 10; s++) await at(250 + s * 1000);
  expect(a.reads).toHaveLength(1);
  invalidate("x");
  await at(12_000);
  expect(a.reads).toHaveLength(2);
});

test("a full read fails for the module that failed, and is over", async () => {
  invalidate();
  await at(0);
  a.last().ok();
  b.last().no(new Error("down"));
  await flush(1);
  expect(stale.refreshing()).toBe(false);
  expect([a.failures, b.failures]).toEqual([[], ["down"]]);
});

test("the end of a full read is told, also of one that failed; that of a round of changes is not", async () => {
  invalidate();
  await at(0);
  a.last().ok();
  await flush(1);
  const open = signals.version();
  expect(stale.refreshing()).toBe(true);
  b.last().no(new Error("down"));
  await flush(1);
  expect(stale.refreshing()).toBe(false);
  expect(signals.version()).toBe(open + 1);
  invalidate("x");
  await at(1000);
  a.last().ok();
  await flush(1);
  expect(signals.version()).toBe(open + 1);
});

test("a full read that ends at its deadline is told, once", async () => {
  invalidate();
  await at(0);
  const open = signals.version();
  await at(30_000);
  expect(stale.refreshing()).toBe(false);
  expect(signals.version()).toBe(open + 1);
  a.last().ok(); // late
  await flush(1);
  expect(signals.version()).toBe(open + 1);
});

test("with nothing noted serve() calls nothing", async () => {
  await serve();
  await serveAsked();
  expect([...a.reads, ...a.ones, ...a.marked, ...b.reads, ...b.marked]).toEqual([]);
});

test("noting the same twice signals once, and a type alone redraws nothing", () => {
  const from = signals.version();
  const since = () => signals.version() - from;
  stale.written();
  expect(since()).toBe(0);
  invalidate("x", "1");
  invalidate("x", "1");
  expect(since()).toBe(1);
  invalidate();
  invalidate();
  expect(since()).toBe(2);
});

test("serveAsked() begins no round and does not wait for one", async () => {
  invalidate("x");
  await at(250);
  invalidate("y");
  invalidate("x", "1");
  setSystemTime(new Date(T0 + 5000));
  expect(stale.anyAsked()).toBe(true);
  await serveAsked(); // ends although the round hangs
  expect(a.ones).toHaveLength(1);
  expect(a.reads).toHaveLength(1);
  expect(stale.anyAsked()).toBe(false);
});

test("serveIn() leaves what an overlay's call finds to the status block", async () => {
  stale.serveIn(cx());
  invalidate("x", "1");
  env.props = { overlay: "o1" };
  stale.serveIn(cx());
  expect(a.ones).toEqual([]);
  signals.takeWork(cx());
  await flush(1);
  expect(a.ones).toHaveLength(1);
});

test("the window reads what is asked for without waiting for its tick", async () => {
  reset();
  let ran = 0;
  registry.define("reads", "a", {
    types: ["x"],
    onScreen: () => true,
    one: async () => void ran++,
  });
  const task = registry.get("window.task", "shell.asked");
  expect(task?.every).toBeUndefined();
  task.run(cx());
  await flush();
  invalidate("x", "1");
  await flush();
  expect(ran).toBe(1);
  expect(registry.get("window.task", "shell.reads")?.every).toBe(250);
});

test("one entry that cannot be read holds back no other", async () => {
  registry.define("reads", "c", {
    types: ["w"],
    onScreen: () => true,
    one: () => {
      throw new Error("gone");
    },
  });
  invalidate("w", "1");
  invalidate("x", "1");
  await serveAsked();
  expect(a.ones).toHaveLength(1);
});

/** The server's list answers these, one after the other; returns the numbers it was asked from. */
function listed(...answers: any[]) {
  const from: any[] = [];
  env.exec = async (_cmd, argv) => {
    from.push(JSON.parse(argv[3]).last ?? null);
    return { code: 0, stdout: JSON.stringify(await answers.shift()), stderr: "" };
  };
  return from;
}
const change = (type: string, uuid: string, operation = "changed") => ({ type, uuid, operation });
/** Modules of the listed types, with a number to ask from. */
async function withNumber(...answers: any[]) {
  registry._resetForTests();
  a = fake("a", ["tickets", "comments"]);
  b = fake("b", ["threads"]);
  const from = listed({ last: 1, full_read: true }, ...answers);
  (await list.changes()).done();
  return from;
}

test("a round reads only what the list names, of every type", async () => {
  await withNumber({ last: 2, changes: [change("bb_thread", "h1"), change("bb_ticket", "t1")] });
  invalidate("tickets");
  await at(250);
  const changed = { tickets: ["t1"], threads: ["h1"] };
  expect(a.reads.map((r) => r.o)).toEqual([{ full: false, types: ["tickets"], changed }]);
  expect(b.reads.map((r) => r.o)).toEqual([{ full: false, types: ["threads"], changed }]);
});

test("a list without changes reads nothing, and the next round begins", async () => {
  const from = await withNumber({ last: 1 }, { last: 1 });
  stale.written();
  await at(250);
  stale.written();
  await at(600);
  expect([a.reads, b.reads]).toEqual([[], []]);
  expect(from).toEqual([null, 1, 1]);
});

test("a type whose last read failed is read again with the next signal, named or not", async () => {
  await withNumber({ last: 1 });
  a.behind = ["tickets"];
  stale.written();
  await at(250);
  expect(a.reads.map((r) => r.o)).toEqual([{ full: false, types: ["tickets"], changed: {} }]);
  expect(b.reads).toEqual([]);
});

test("what is gone is dropped everywhere, on screen or not", async () => {
  await withNumber({ last: 2, changes: [change("bb_thread", "h1", "deleted")] });
  b.off.add("threads");
  stale.written();
  await at(250);
  expect([a.dropped, b.dropped]).toEqual([[{ threads: ["h1"] }], [{ threads: ["h1"] }]]);
  expect([b.reads, b.marked]).toEqual([[], []]);
});

test("changes that were not all read are named again", async () => {
  const answer = { last: 2, changes: [change("bb_ticket", "t1")] };
  const from = await withNumber(answer, answer, { last: 2 });
  const rounds: [number, () => void][] = [
    [250, () => a.last().no(new Error("no"))],
    [900, () => a.last().ok()],
  ];
  for (const [ms, end] of rounds) {
    stale.written();
    await at(ms);
    end();
    await flush(1);
  }
  stale.written();
  await at(1300);
  expect(from).toEqual([null, 1, 1, 2]);
  expect(a.failures).toEqual(["no"]);
});

test("a log that cannot tell what was missed has everything read in full", async () => {
  await withNumber({ last: 9, full_read: true });
  stale.written();
  await at(250);
  await at(500);
  expect(a.reads.map((r) => r.o.full)).toEqual([true]);
});

test("a list that never answers fails its round after 30 s; a full read does not wait for it", async () => {
  await withNumber(new Promise(() => {}), new Promise(() => {}));
  stale.written();
  await at(250);
  await at(30_250);
  expect(a.failures).toHaveLength(1);
  stale.written();
  await at(30_600);
  invalidate();
  await at(30_601);
  expect(a.reads.map((r) => r.o.full)).toEqual([true]);
});
