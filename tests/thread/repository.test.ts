// thread/repository and thread/model: a project's threads as the server tells them.
import { beforeEach, expect, test } from "bun:test";
import { backend, resetMod } from "../fixtures/shop";
import { fetched, reset } from "../harness";

const repository: any = await import("../../mods/bakers/thread/repository.js");
const { inOrder }: any = await import("../../mods/bakers/thread/model.js");

beforeEach(() => {
  reset();
  resetMod();
});

const RUNNER = { id: "c1", label: "studio-mac · acme-shop", project: "p1", owner: "u-me" };
const at = (day: number) => `2026-12-${String(day).padStart(2, "0")}T10:00:00+00:00`;
const run = (id: string, n: number, extra: any = {}) => ({ id, n, state: "running", ...extra });
const serve = (threads: any[], extra: any = {}) =>
  backend({ jsonapi: { runners: [RUNNER], threads, ...extra } });

test("listThreads: the project's threads only, the ended ones last, newest first", async () => {
  serve([
    { id: "t1", state: "ended", created: at(20), runner: "c1" },
    { id: "t2", state: "running", created: at(10), runner: "c1" },
    { id: "t3", state: "new", created: at(11), runner: "c1" },
    { id: "t4", state: "ended", created: at(21), runner: "c1" },
    { id: "t5", state: "running", project: "p2" },
  ]);
  const uuids = (await repository.listThreads("p1")).map((t: any) => t.uuid);
  expect(uuids).toEqual(["t3", "t2", "t4", "t1"]);
});

test("a thread carries its runner, the runner's owner and its run", async () => {
  const runs = [run("r1", 1, { executor: "herdr-core", runtime: "host" })];
  serve([
    { id: "t1", title: "Fix the build", state: "running", created: at(1), runner: "c1", runs },
  ]);
  expect(await repository.listThreads("p1")).toMatchObject([
    {
      uuid: "t1",
      title: "Fix the build",
      state: "running",
      created: at(1),
      runner: "c1",
      runnerLabel: "studio-mac · acme-shop",
      owner: { uuid: "u-me", name: "Pascal Glass" },
      run: { uuid: "r1", number: 1, state: "running", executor: "herdr-core", runtime: "host" },
    },
  ]);
});

// The rows come sorted by uuid, which says nothing about their age.
test("the newest run of a thread wins, whatever its uuid", async () => {
  const runs = [run("a", 12, { runtime: "docker" }), run("b", 9, { runtime: "host" })];
  serve([{ id: "t1", state: "running", runner: "c1", runs }]);
  expect((await repository.listThreads("p1"))[0].run.runtime).toBe("docker");
});

test("a thread without a run has none, one whose runner was deleted has no runner", async () => {
  serve([{ id: "t1", state: "new" }]);
  expect((await repository.listThreads("p1"))[0]).toMatchObject({
    runner: null,
    runnerLabel: null,
    owner: null,
    run: null,
  });
});

test("every page is read", async () => {
  const many = Array.from({ length: 60 }, (_, i) => ({
    id: `t${i}`,
    state: "running",
    runner: "c1",
    runs: [run(`r${i}`, i)],
  }));
  serve(many);
  const all = await repository.listThreads("p1");
  expect(all).toHaveLength(60);
  expect(all.every((t: any) => t.run)).toBe(true);
  expect(fetched().filter((u) => u.includes("/bb_run/thread?"))).toHaveLength(2);
});

test("inOrder does not change its argument and keeps the order of equals", () => {
  const t = (uuid: string, state: string, created: string) => ({ uuid, state, created });
  const given = [t("a", "ended", at(1)), t("b", "waiting", at(1)), t("c", "new", at(1))];
  expect(inOrder(given).map((x: any) => x.uuid)).toEqual(["b", "c", "a"]);
  expect(given.map((x) => x.uuid)).toEqual(["a", "b", "c"]);
});

test("listLabels: the workspace's agent and runtime labels, sorted, no others", async () => {
  serve([], {
    catalog: {
      labels: ["runtime:docker", "ready-to-test", "agent:codex", "agent:claude", "agents"],
    },
    foreign: { labels: ["agent:elsewhere"] },
  });
  expect(await repository.listLabels("w1")).toEqual([
    "agent:claude",
    "agent:codex",
    "runtime:docker",
  ]);
});

const T = Date.parse("2026-12-31T10:00:00Z");
const S = T / 1000;
const iso = (s: number) => new Date(T + s * 1000).toISOString();
const SINCE = { threads: S + 100, runs: S + 100 };

test("changedThreads: a changed thread, and one whose run changed, keep their newest run", async () => {
  serve([
    {
      id: "t1",
      state: "running",
      runner: "c1",
      changed: iso(0),
      runs: [run("r1", 1, { changed: iso(0) })],
    },
    {
      id: "t2",
      state: "running",
      runner: "c1",
      changed: iso(0),
      runs: [
        run("a", 12, { runtime: "docker", changed: iso(0) }),
        run("b", 9, { changed: iso(200) }),
      ],
    },
    { id: "t3", state: "new", changed: iso(150) },
    { id: "t4", state: "new", changed: iso(900), project: "p2" },
  ]);
  const { threads, newest } = await repository.changedThreads("p1", SINCE);
  expect(threads.map((t: any) => t.uuid).sort()).toEqual(["t2", "t3"]);
  expect(threads.find((t: any) => t.uuid === "t2")).toMatchObject({
    runnerLabel: "studio-mac · acme-shop",
    run: { runtime: "docker" },
  });
  expect(newest).toEqual({ threads: S + 150, runs: S + 200 });
});

test("changedThreads: without a change only the two questions are sent", async () => {
  serve([{ id: "t1", state: "new", changed: iso(0) }]);
  expect(await repository.changedThreads("p1", SINCE)).toEqual({ threads: [], newest: SINCE });
  expect(fetched().filter((u) => u.includes("/jsonapi/bb_"))).toHaveLength(2);
});

test("newestChange: the project's newest thread and run change", async () => {
  serve([
    { id: "t1", state: "new", changed: iso(3), runs: [run("r1", 1, { changed: iso(4) })] },
    { id: "t2", state: "new", changed: iso(9), project: "p2" },
  ]);
  expect(await repository.newestChange("p1")).toEqual({ threads: S + 3, runs: S + 4 });
  expect(await repository.newestChange("p3")).toEqual({ threads: 0, runs: 0 });
});
