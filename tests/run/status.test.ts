// A run's status (run/status.js): every row of its table, and which of several counts.
import { expect, test } from "bun:test";
import "../harness";

const { statusOf, strongest, WAITING_AFTER_MS }: any = await import(
  "../../mods/bakers/run/status.js"
);

const NOW = 1_800_000_000_000;
const MIN = 60_000;
const run = (state: string) => ({ state }) as any;
const seen = (status: string | null, ago = 0, kind: string | null = null) => ({
  status,
  kind,
  since: NOW - ago,
});
const name = (r: any, s: any) => statusOf(r, s, NOW)?.name ?? null;

test("an agent waits after ten minutes at rest", () => {
  expect(WAITING_AFTER_MS).toBe(10 * MIN);
});

test.each([
  ["running", seen("blocked"), "blocked"],
  ["claimed", seen("blocked"), "blocked"],
  ["running", seen("idle", 10 * MIN + 1), "waiting"],
  ["running", seen("done", 10 * MIN + 1), "waiting"],
  ["running", null, "unknown"],
  ["running", seen(null), "unknown"],
  ["running", seen("working", 60 * MIN), "working"],
  ["claimed", null, "starting"],
  ["claimed", seen(null), "starting"],
  ["running", seen("idle", 10 * MIN), "idle"],
  ["running", seen("done"), "idle"],
  ["expired", seen("working"), null],
  ["done", null, null],
] as [string, any, string | null][])(
  "a %s run with the terminal %p is %p",
  (state, terminal, expected) => {
    expect(name(run(state), terminal)).toBe(expected);
  },
);

test("without a run only a blocked terminal counts", () => {
  expect(name(null, seen("blocked"))).toBe("blocked");
  for (const s of ["working", "idle", "done", null])
    expect(name(null, seen(s, 60 * MIN))).toBeNull();
  expect(name(null, null)).toBeNull();
});

test("a rest without a known time, or one that begins in the future, is idle", () => {
  expect(name(run("running"), { status: "idle", kind: null, since: null })).toBe("idle");
  expect(name(run("running"), seen("idle", -5 * MIN))).toBe("idle");
});

test("a status tells since when, what the agent asks and whether there is a terminal", () => {
  expect(statusOf(run("running"), seen("blocked", MIN, "question"), NOW)).toEqual({
    name: "blocked",
    since: NOW - MIN,
    kind: "question",
    seen: true,
  });
  expect(statusOf(run("running"), null, NOW)).toEqual({
    name: "unknown",
    since: null,
    kind: null,
    seen: false,
  });
  expect(statusOf(run("running"), seen(null), NOW).seen).toBe(true);
});

test("the most urgent status wins, whatever the order", () => {
  const order = ["blocked", "waiting", "unknown", "working", "starting", "idle"];
  const all = order.map((n) => ({ name: n, since: null, kind: null, seen: true })) as any[];
  for (let i = 0; i < order.length; i++) {
    expect(strongest([...all.slice(i)].reverse())?.name).toBe(order[i]);
    expect(strongest([null, ...all.slice(i)])?.name).toBe(order[i]);
  }
  expect(strongest([null, null])).toBeNull();
});

test("of two equal ones the first wins", () => {
  const a = { name: "blocked", since: 1, kind: null, seen: true };
  expect(strongest([a, { ...a, since: 2 }])).toBe(a);
});
