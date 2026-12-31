// thread/store: when the open project's threads are read, and what stays when a read fails.
import { beforeEach, expect, test } from "bun:test";
import { resetMod } from "../fixtures/shop";
import { broken, intercept, opened, read, thread } from "../fixtures/threads";
import { env, fetched, flush, reset, tools } from "../harness";

const store: any = await import("../../mods/bakers/thread/store.js");
const project: any = await import("../../mods/bakers/project/state.js");
const { findNode }: any = await import("../../mods/bakers/core/herdr.js");

beforeEach(() => {
  reset();
  resetMod();
});

const reads = () => fetched().filter((u) => u.includes("/bb_thread/bb_thread?")).length;
const uuids = (p: string) => store.threadsOf(p).map((t: any) => t.uuid);
const START = Date.now();
/** The window task's tick `s` seconds after the start. */
const tick = async (s: number) => {
  await store.serve(START + s * 1000);
  await flush(4);
};

test("reads only while the project is in front", async () => {
  await opened([thread("t1")]);
  const center = findNode(env.layout, "center");
  env.shared["bakers.front"] = null; // what openProject asked for has long landed
  center.active = "detail-ticket";
  await tick(0);
  expect(reads()).toBe(0);
  expect(store.stateOf("p1")).toEqual({ loaded: false, error: null });
  center.active = "detail-project";
  await tick(1);
  expect(reads()).toBe(1);
  expect(uuids("p1")).toEqual(["t1"]);
  expect(store.threadOf("t1")?.title).toBe("Title t1");
  expect(store.threadOf("t9")).toBeNull();
  expect(store.stateOf("p1")).toEqual({ loaded: true, error: null });
});

test("every 5 s while a thread waits or runs", async () => {
  await opened([thread("t1", "waiting"), thread("t2", "ended")]);
  for (const s of [0, 1, 4]) await tick(s);
  expect(reads()).toBe(1);
  await tick(5);
  expect(reads()).toBe(2);
});

test("every 30 s while none does", async () => {
  await opened([thread("t1", "new"), thread("t2", "ended")]);
  for (const s of [0, 5, 29]) await tick(s);
  expect(reads()).toBe(1);
  await tick(30);
  expect(reads()).toBe(2);
});

test("at once for a project just selected or opened again, and when asked", async () => {
  await opened([thread("t1", "ended"), thread("t2", "ended", { project: "p2" })]);
  await tick(0);
  project.selectProject("p2");
  await tick(1);
  expect(uuids("p2")).toEqual(["t2"]);
  project.selectProject("p1");
  await tick(2);
  expect(reads()).toBe(3);
  env.shared["bakers.projectAt"] = 1; // opened again
  await tick(3);
  expect(reads()).toBe(4);
  store.requestThreads();
  await tick(4);
  await tick(5);
  expect(reads()).toBe(5);
});

test("a late answer of another project never shows under the open one", async () => {
  await opened([thread("t1"), thread("t2", "running", { project: "p2" })]);
  let release = () => {};
  const real = env.fetch;
  env.fetch = async (url: string, opts?: any) => {
    const answer = await real(url, opts);
    if (url.includes("bb_thread/bb_thread") && url.includes("p1"))
      await new Promise<void>((ok) => {
        release = ok;
      });
    return answer;
  };
  void store.serve(START);
  await flush(4);
  project.selectProject("p2");
  await tick(1);
  expect(uuids("p2")).toEqual(["t2"]);
  release();
  await flush(4);
  expect(uuids("p2")).toEqual(["t2"]);
});

test("a request during a read is answered by a read of its own, never two at once", async () => {
  const threads = [thread("t1")];
  await opened(threads);
  let release = () => {};
  const stop = intercept(
    "/bb_thread/bb_thread",
    () =>
      new Promise((_ok, no) => {
        release = () => no(new Error("gone"));
      }),
  );
  void store.serve(START);
  await flush(4);
  store.requestThreads();
  await tick(1);
  expect(reads()).toBe(1);
  release();
  await flush(4);
  stop();
  await tick(2);
  expect(reads()).toBe(2);
  expect(uuids("p1")).toEqual(["t1"]);
});

test("a failed read keeps the rows and sets the error; the next good one clears it", async () => {
  await read([thread("t1")]);
  const heal = intercept("/bb_thread/", broken);
  store.requestThreads();
  await tick(1);
  expect(uuids("p1")).toEqual(["t1"]);
  expect(store.stateOf("p1").error.message).toBe("HTTP 500: bb_thread/bb_thread");
  heal();
  store.requestThreads();
  await tick(2);
  expect(store.stateOf("p1")).toEqual({ loaded: true, error: null });
});

test("a first read that failed is not loaded: nobody takes it for an empty list", async () => {
  await opened([]);
  intercept("/bb_run/thread", broken);
  await tick(0);
  expect(store.stateOf("p1").loaded).toBe(false);
  expect(store.stateOf("p1").error.message).toBe("HTTP 500: bb_run/thread");
});

test("a read open for 30 s fails as offline, and the next one is due", async () => {
  await opened([thread("t1")]);
  const heal = intercept("/bb_thread/", () => new Promise(() => {}));
  void store.serve(START);
  await flush(4);
  await tick(29);
  expect(store.stateOf("p1").error).toBeNull();
  heal();
  await tick(30);
  expect(store.stateOf("p1").error).toMatchObject({
    offline: true,
    message: "bakers offline: the threads did not load within 30 s",
  });
  store.requestThreads();
  await tick(31);
  expect(store.stateOf("p1")).toEqual({ loaded: true, error: null });
});

const failed = (id: string) =>
  thread(id, "ended", { runs: [{ id: `r-${id}`, n: 1, state: "failed" }] });
const asked = () => tools().filter(([t]) => t === "bakers_thread_read");

test("reasons: only of ended threads whose run failed, at most 3 at a time, each once", async () => {
  const many = Array.from({ length: 60 }, (_, i) => failed(`t${i}`));
  await opened([...many, thread("ok", "ended"), thread("busy")], {
    bakers_thread_read: ({ thread }: any) => ({ reason: `Reason ${thread}` }),
  });
  const real = env.exec;
  let open = 0;
  let most = 0;
  env.exec = async (cmd, args, opts) => {
    if (args[1] !== "bakers_thread_read") return real(cmd, args, opts);
    most = Math.max(most, ++open);
    await new Promise((r) => setTimeout(r, 0));
    open--;
    return real(cmd, args, opts);
  };
  await tick(0);
  await flush(120);
  await tick(5);
  await flush(20);
  expect(most).toBe(3);
  const threads = asked().map(([, a]) => a.thread);
  expect(threads).toHaveLength(60);
  expect(new Set(threads).size).toBe(60);
  expect(store.reasonFor("t7")).toBe("Reason t7");
  expect(store.reasonFor("ok")).toBeNull();
});

test("a reason that could not be read is not asked again until requestThreads()", async () => {
  let broken = true;
  await opened([failed("t1")], {
    bakers_thread_read: () => (broken ? new Error("down") : { reason: "No agent x" }),
  });
  await tick(0);
  await tick(30);
  expect(asked()).toHaveLength(1);
  expect(store.reasonFor("t1")).toBeNull();
  broken = false;
  store.requestThreads();
  await tick(31);
  expect(store.reasonFor("t1")).toBe("No agent x");
});

test("labels: read once per project, again when asked; a failure is told", async () => {
  await opened([], { jsonapi: { catalog: { labels: ["agent:claude", "idea"] } } });
  const labelReads = () => fetched().filter((u) => u.includes("/bb_term/label?")).length;
  const before = labelReads();
  expect(store.labelsOf("p1")).toEqual({ labels: [], error: null, loaded: false });
  await tick(0);
  await tick(30);
  expect(labelReads() - before).toBe(1);
  expect(store.labelsOf("p1")).toEqual({ labels: ["agent:claude"], error: null, loaded: true });
  intercept("/bb_term/", broken);
  store.requestThreads();
  await tick(31);
  expect(store.labelsOf("p1")).toMatchObject({ labels: ["agent:claude"], loaded: true });
  expect(store.labelsOf("p1").error.message).toBe("HTTP 500: bb_term/label");
});
