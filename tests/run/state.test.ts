// The terminals of runs (run/state.js): which one belongs to which run, since when it rests, and the
// watcher that tells when a status changes.
import { beforeEach, describe, expect, test } from "bun:test";
import { env, fetched, reset } from "../harness";

const state: any = await import("../../mods/bakers/run/state.js");
const { version }: any = await import("../../mods/bakers/core/signal.js");
const registry: any = await import("../../mods/bakers/core/registry.js");
const { liveTerminals, look, statusOfRuns } = state;

const T0 = 1_800_000_000_000;
const MIN = 60_000;

beforeEach(() => {
  reset();
  state._resetForTests();
  env.machines = [{ name: null, layout: "ready" }];
});

const term = (status: string | null, o: any = {}) => ({
  address: "t7",
  state: "live",
  status,
  labels: { "bakers.ticket": "SHOP-41", "bakers.run": "4" },
  ...o,
});
const RUN = { uuid: "r4", number: 4, state: "running", started_at: "2027-01-01T10:00:00Z" };
/** The status of run 4 by the terminals there now. */
const statusAt = (now: number, runs: any[] = [RUN]) =>
  statusOfRuns(runs, liveTerminals("bakers.ticket", ["SHOP-41"]), now);
/** The terminal reports `status` and the watcher looks. Gives how many signals that took. */
function seenAt(now: number, ...terminals: any[]) {
  const before = version();
  env.terminals = terminals;
  look(now);
  return version() - before;
}

describe("since when an agent rests", () => {
  test("idle turns to waiting by itself after ten minutes, with one signal", () => {
    seenAt(T0, term("idle"));
    expect(statusAt(T0).name).toBe("idle");
    expect(seenAt(T0 + 10 * MIN, term("idle"))).toBe(0);
    expect(statusAt(T0 + 10 * MIN).name).toBe("idle");
    expect(seenAt(T0 + 10 * MIN + 1, term("idle"))).toBe(1);
    expect(statusAt(T0 + 10 * MIN + 1)).toMatchObject({ name: "waiting", since: T0 });
    expect(seenAt(T0 + 11 * MIN, term("idle"))).toBe(0);
  });

  test("looking at a done agent does not start the time anew, and is no change", () => {
    seenAt(T0, term("done"));
    expect(seenAt(T0 + 5 * MIN, term("idle"))).toBe(0);
    look(T0 + 10 * MIN + 1);
    expect(statusAt(T0 + 10 * MIN + 1).name).toBe("waiting");
  });

  test.each(["working", "blocked"])("%s in between does", (between) => {
    seenAt(T0, term("idle"));
    seenAt(T0 + 5 * MIN, term(between));
    seenAt(T0 + 6 * MIN, term("idle"));
    look(T0 + 15 * MIN);
    expect(statusAt(T0 + 15 * MIN).name).toBe("idle");
    expect(statusAt(T0 + 16 * MIN + 1).name).toBe("waiting");
  });

  test("agents() knows better than the memory", () => {
    env.agents = [{ address: "t7", since: T0 - 11 * MIN }];
    seenAt(T0, term("idle"));
    expect(statusAt(T0)).toMatchObject({ name: "waiting", since: T0 - 11 * MIN });
    // its pane was closed: agents() lists it no more
    env.agents = [];
    look(T0 + MIN);
    expect(statusAt(T0 + MIN)).toMatchObject({ name: "waiting", since: T0 - 11 * MIN });
  });

  test("a machine Herdr no longer lists is away too", () => {
    const vps = { ...term("idle"), address: "vps/t7" };
    const here = { name: null, layout: "ready" };
    env.machines = [here, { name: "vps", layout: "ready" }];
    seenAt(T0, vps);
    env.machines = [here];
    for (let i = 1; i <= 20; i++) seenAt(T0 + i * 500);
    env.machines = [here, { name: "vps", layout: "ready" }];
    seenAt(T0 + 11 * MIN, vps);
    expect(statusAt(T0 + 11 * MIN)).toMatchObject({ name: "waiting", since: T0 });
  });

  test("after a restart of Herdr the time herdr-core kept counts", () => {
    seenAt(T0, term("idle", { status_ms: T0 - 11 * MIN }));
    expect(statusAt(T0)).toMatchObject({ name: "waiting", since: T0 - 11 * MIN });
  });

  // Herdr takes the time over when it connects and leaves it as it was with every later change
  test("that time does not count for what the agent does later", () => {
    const old = { status_ms: T0 - 11 * MIN };
    seenAt(T0, term("idle", old));
    seenAt(T0 + MIN, term("working", old));
    expect(statusAt(T0 + MIN)).toMatchObject({ name: "working", since: T0 + MIN });
    seenAt(T0 + 2 * MIN, term("idle", old));
    expect(statusAt(T0 + 2 * MIN)).toMatchObject({ name: "idle", since: T0 + 2 * MIN });
  });

  test("a machine that comes back tells what its agent did meanwhile", () => {
    seenAt(T0, term("idle"));
    seenAt(T0 + 9 * MIN, term("idle", { status_ms: T0 + 8 * MIN }));
    expect(statusAt(T0 + 11 * MIN)).toMatchObject({ name: "idle", since: T0 + 8 * MIN });
  });

  test("before the watcher's look a changed status has no time of the one before", () => {
    seenAt(T0, term("idle"));
    env.terminals = [term("blocked")];
    expect(statusAt(T0 + MIN)).toMatchObject({ name: "blocked", since: null });
  });

  test("a machine that drops keeps the time, also when its terminal goes a moment before", () => {
    const vps = (layout: string) => [
      { name: null, layout: "ready" },
      { name: "vps", layout },
    ];
    const there = term("idle", { address: "vps/t7" });
    env.machines = vps("ready");
    seenAt(T0, there);
    seenAt(T0 + 5 * MIN); // still called ready
    env.machines = vps("unavailable");
    for (let i = 1; i < 60; i++) seenAt(T0 + 5 * MIN + i * 500);
    env.machines = vps("ready");
    seenAt(T0 + 6 * MIN - 500); // ready a moment before it lists them
    seenAt(T0 + 6 * MIN, there);
    expect(statusAt(T0 + 10 * MIN + 1)).toMatchObject({ name: "waiting", since: T0 });
  });

  test("a terminal that went for good is forgotten", () => {
    seenAt(T0, term("idle"));
    for (let i = 1; i <= 20; i++) seenAt(T0 + i * 500);
    seenAt(T0 + 5 * MIN, term("idle"));
    expect(statusAt(T0 + 10 * MIN + 1).name).toBe("idle");
    expect(statusAt(T0 + 15 * MIN + 1).name).toBe("waiting");
  });
});

describe("the watcher", () => {
  test("each change signals once, in both directions", () => {
    expect(seenAt(T0)).toBe(0);
    expect(seenAt(T0, term("working"))).toBe(1); // it came
    expect(seenAt(T0, term("blocked"))).toBe(1);
    expect(seenAt(T0, term("working"))).toBe(1);
    expect(seenAt(T0, term("blocked", { report: { kind: "question" } }))).toBe(1);
    expect(seenAt(T0, term("blocked", { report: { kind: "permission" } }))).toBe(1);
    expect(seenAt(T0, term("blocked", { report: { kind: "permission" } }))).toBe(0);
    expect(seenAt(T0)).toBe(1); // it went
    expect(seenAt(T0)).toBe(0);
  });

  test("a thread's terminal is watched too, and what has no label of ours is not", () => {
    const thread = (status: string) => term(status, { labels: { "bakers.thread": "t1" } });
    seenAt(T0, thread("working"));
    expect(seenAt(T0, thread("blocked"))).toBe(1);
    const shell = (status: string) => term(status, { address: "t9", labels: {} });
    expect(seenAt(T0, thread("blocked"), shell("working"))).toBe(0);
    expect(seenAt(T0, thread("blocked"), shell("idle"))).toBe(0);
  });

  test("it asks nobody for anything", () => {
    for (let i = 0; i < 10; i++) seenAt(T0 + i * 500, term(i % 2 ? "working" : "idle"));
    expect(fetched()).toEqual([]);
    expect(env.calls).toEqual([]);
  });

  test("the window looks twice a second", () => {
    const task = registry.get("window.task", "run.watch");
    expect(task.every).toBe(500);
    env.terminals = [term("blocked")];
    const before = version();
    task.run();
    expect(version()).toBe(before + 1);
  });
});

describe("which terminal belongs to which run", () => {
  const of = (address: string, number: string | null, status: string, ago = 0) => {
    env.agents.push({ address, since: T0 - ago });
    return term(status, {
      address,
      labels: { "bakers.ticket": "SHOP-41", ...(number ? { "bakers.run": number } : {}) },
    });
  };

  test("one left by an earlier run counts only when it is blocked", () => {
    env.terminals = [of("t3", "3", "idle", 60 * MIN), of("t4", "4", "working")];
    expect(statusAt(T0).name).toBe("working");
    env.terminals = [
      term("blocked", { address: "t3", labels: { "bakers.ticket": "SHOP-41", "bakers.run": "3" } }),
      env.terminals[1],
    ];
    expect(statusAt(T0).name).toBe("blocked");
  });

  test("with only an earlier run's terminal the run has none here", () => {
    env.terminals = [of("t3", "3", "idle")];
    expect(statusAt(T0)).toMatchObject({ name: "unknown", seen: false });
  });

  for (const label of ["bakers.ticket", "bakers.thread"])
    test(`the most urgent of several runs counts (${label})`, () => {
      const RUN5 = { ...RUN, uuid: "r5", number: 5 };
      const its = (t: any) => ({ ...t, labels: { ...t.labels, [label]: "x1" } });
      const now = () => statusOfRuns([RUN, RUN5], liveTerminals(label, ["x1"]), T0).name;
      env.terminals = [its(of("t4", "4", "working")), its(of("t5", "5", "idle", 11 * MIN))];
      expect(now()).toBe("waiting");
      env.terminals = [env.terminals[0]];
      expect(now()).toBe("unknown");
    });

  test("without the label of a run, or while a run's number is not known, it is the newest run's", () => {
    env.terminals = [of("t4", null, "working")];
    expect(statusAt(T0).name).toBe("working");
    env.terminals = [of("t4", "4", "working")];
    expect(statusAt(T0, [{ ...RUN, number: null }]).name).toBe("working");
  });

  test("of several terminals of one run the most urgent counts", () => {
    env.terminals = [of("t4", "4", "working"), of("t5", "4", "blocked")];
    expect(statusAt(T0).name).toBe("blocked");
  });

  test("the terminal of a ticket is known by its identifier or its uuid, and only a live one counts", () => {
    env.terminals = [term("idle"), term("idle", { address: "t8", state: "exited" })];
    expect(liveTerminals("bakers.ticket", ["SHOP-41", undefined])).toEqual([env.terminals[0]]);
    expect(liveTerminals("bakers.ticket", ["x", undefined])).toEqual([]);
  });
});
