// Which runs the list at the lower left has, in what order, and what each row says.
import { beforeEach, expect, test } from "bun:test";
import { live, NOW, resetMod } from "../fixtures/shop";
import { env, reset } from "../harness";

const { activeRuns }: any = await import("../../mods/bakers/ticket/presenter/active-runs.js");
const { terminalOfRun }: any = await import("../../mods/bakers/run/state.js");

beforeEach(() => {
  reset();
  resetMod();
});

const MIN = 60_000;
const ago = (minutes: number) => new Date(NOW - minutes * MIN).toISOString();
const run = (number: number | null, extra: any = {}) => ({
  uuid: `r${number}`,
  number,
  state: "running",
  started_at: ago(10),
  runner: "mine",
  ...extra,
});
const ticket = (id: string, runs: any[]) => ({
  id,
  uuid: `u-${id}`,
  title: `Title ${id}`,
  runs,
});
const RUNNERS: Record<string, any> = {
  mine: { online: true, owner: { uuid: "me" }, executor: null, machine: "m1" },
  second: { online: true, owner: { uuid: "me" }, executor: null, machine: "m2" },
  tmux: { online: true, owner: { uuid: "me" }, executor: "tmux", machine: "m1" },
  offline: { online: false, owner: { uuid: "me" }, machine: "m1" },
  theirs: { online: true, owner: { uuid: "you" }, machine: "m1" },
  nobodys: { online: true, owner: null, machine: "m1" },
};
const MACHINES: Record<string, any> = { m1: { name: "studio" }, m2: { name: "vps" } };

const listed = (records: any[], terminals: any[] = [], o: any = {}) =>
  activeRuns({
    records,
    me: "me",
    runner: (uuid: string) => RUNNERS[uuid] ?? null,
    machine: (uuid: string) => MACHINES[uuid] ?? null,
    terminals: (id: string) => terminals.filter((t) => t.labels["bakers.ticket"] === id),
    now: NOW,
    ...o,
  });
const numbered = (address: string, id: string, number: number | null, extra: any = {}) =>
  live(address, id, {
    labels: { "bakers.ticket": id, ...(number === null ? {} : { "bakers.run": String(number) }) },
    ...extra,
  });

test.each([
  ["claimed", { state: "claimed" }, true],
  ["running", {}, true],
  ["expired", { state: "expired" }, false],
  ["done", { state: "done" }, false],
  ["on another person's runner", { runner: "theirs" }, false],
  ["on a runner without a known owner", { runner: "nobodys" }, false],
  ["on a runner that is offline", { runner: "offline" }, false],
  ["on a runner nobody read", { runner: "unknown" }, false],
  ["without a runner", { runner: null }, false],
] as [string, any, boolean][])("a run %s: listed %p %p", (_what, extra, expected) => {
  expect(listed([ticket("A-1", [run(1, extra)])])).toHaveLength(expected ? 1 : 0);
});

test("without a signed-in user there is none", () => {
  const records = [ticket("A-1", [run(1, { runner: "nobodys" }), run(2)])];
  expect(listed(records, [], { me: null })).toEqual([]);
});

test("a row: the run, its ticket, its dot and its terminal", () => {
  const terminal = numbered("t7", "A-1", 1, { status: "working" });
  expect(listed([ticket("A-1", [run(1)])], [terminal])).toEqual([
    {
      key: "r1",
      ticket: "A-1",
      title: "Title A-1",
      dot: { state: "working", title: "Working" },
      needs: null,
      reason: null,
      terminal: "t7",
    },
  ]);
});

test("two runs of a ticket are two rows, each with the terminal of its number", () => {
  const rows = listed(
    [ticket("A-1", [run(1), run(2, { started_at: ago(5) })])],
    [numbered("t1", "A-1", 1), numbered("vps/t2", "A-1", 2)],
  );
  expect(rows.map((r: any) => [r.key, r.terminal])).toEqual([
    ["r2", "vps/t2"],
    ["r1", "t1"],
  ]);
});

test("without a number on either side it is the ticket's only terminal", () => {
  const [one, two] = [numbered("t1", "A-1", 1), numbered("t2", "A-1", null)];
  expect(terminalOfRun(run(null), [one])).toBe(one);
  expect(terminalOfRun(run(1), [two])).toBe(two);
  expect(terminalOfRun(run(1), [two, one])).toBe(one);
  expect(terminalOfRun(run(2), [one])).toBeUndefined();
  expect(terminalOfRun(run(null), [one, two])).toBeUndefined();
  expect(terminalOfRun(run(1), [])).toBeUndefined();
});

test("those that wait for you first, then the newest; one not started yet is the newest", () => {
  const records = [
    ticket("A-2", [run(1)]),
    ticket("A-10", [run(2)]),
    ticket("A-3", [run(3, { started_at: ago(2) })]),
    ticket("A-4", [run(4, { state: "claimed", started_at: null })]),
    ticket("A-5", [run(5, { started_at: ago(90) })]),
  ];
  const blocked = numbered("t5", "A-5", 5, { status: "blocked" });
  const order = ["A-5", "A-4", "A-3", "A-2", "A-10"];
  expect(listed(records, [blocked]).map((r: any) => r.ticket)).toEqual(order);
  expect(listed([...records].reverse(), [blocked]).map((r: any) => r.ticket)).toEqual(order);
});

test.each([
  ["permission", "needs you · Asks for permission"],
  ["question", "needs you · Asked a question"],
  ["auth", "needs you · Needs you to sign in"],
  [undefined, "needs you · Waits for you"],
])("a blocked run that reports %p says: %s", (kind, needs) => {
  const terminal = numbered("t7", "A-1", 1, { status: "blocked", report: { kind } });
  const [row] = listed([ticket("A-1", [run(1)])], [terminal]);
  expect([row.needs, row.reason, row.dot.state]).toEqual([needs, null, "blocked"]);
});

test("a run without a terminal here says why, each by its own runner and machine", () => {
  env.machines = [{ name: "vps", layout: "ready" }];
  const rows = listed([
    ticket("A-1", [run(1), run(2, { runner: "second" })]),
    ticket("A-2", [run(3, { runner: "tmux" })]),
  ]);
  expect(Object.fromEntries(rows.map((r: any) => [r.key, [r.reason, r.terminal]]))).toEqual({
    r1: ["The run is on studio, which Herdr is not connected to", null],
    r2: ["No live run terminal", null],
    r3: ["The run's terminal is in tmux, not in Herdr", null],
  });
});
