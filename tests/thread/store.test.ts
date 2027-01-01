// thread/store: when the open project's threads are read, and what stays when a read fails.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { changeList } from "../fixtures/change-list";
import { resetMod } from "../fixtures/shop";
import { broken, intercept, opened, read, thread } from "../fixtures/threads";
import { env, fetched, flush, reset, tools } from "../harness";

const store: any = await import("../../mods/bakers/thread/store.js");
const project: any = await import("../../mods/bakers/project/state.js");
const stale: any = await import("../../mods/bakers/core/stale.js");
const { version }: any = await import("../../mods/bakers/core/signal.js");
const { all }: any = await import("../../mods/bakers/core/registry.js");
const { findNode }: any = await import("../../mods/bakers/core/herdr.js");

const START = Date.now();
beforeEach(() => {
  reset();
  resetMod();
  setSystemTime(new Date(START));
});
afterEach(() => setSystemTime());

/** Every thread of a project, in full. */
const lists = () =>
  fetched().filter(
    (u) =>
      u.includes("/bb_thread/bb_thread?") &&
      u.includes("[path]=project_id.id") &&
      !u.includes("[path]=changed") &&
      !u.includes("[path]=id&") &&
      !u.includes("page[limit]=1&"),
  ).length;
/** The questions what changed. */
const rounds = () =>
  fetched().filter((u) => u.includes("/bb_thread/bb_thread?") && u.includes("[path]=changed"))
    .length;
const reads = () => lists() + rounds();
const uuids = (p: string) => store.threadsOf(p).map((t: any) => t.uuid);
const iso = (s: number) => new Date(START + s * 1000).toISOString();
/** The window's tasks `s` seconds after the start. */
const tick = async (s: number) => {
  setSystemTime(new Date(START + s * 1000));
  store.openStale();
  void stale.serve();
  await flush(4);
};
/** Something wrote; the window's look at `s` seconds. */
const signalled = async (s: number) => {
  stale.written();
  await tick(s);
};
const show = (kind: string | null) => {
  env.shared["bakers.front"] = null;
  findNode(env.layout, "center").active = kind ? `detail-${kind}` : "main";
};
/** Opens a project as the tree does, `at` seconds after the start. */
const open = (uuid: string, at: number) => {
  project.selectProject(uuid);
  env.shared["bakers.projectAt"] = START + at * 1000;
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

test("an open project sends nothing for ten minutes while a thread runs", async () => {
  await opened([thread("t1", "waiting"), thread("t2")]);
  await tick(0);
  expect(lists()).toBe(1);
  env.calls.length = 0;
  for (let s = 1; s <= 600; s += 3) await tick(s);
  expect(fetched()).toEqual([]);
});

test("a signal asks only for what changed; the others stay the same objects", async () => {
  const threads = [thread("t1"), thread("t2"), thread("t3", "ended")].map((t) => ({
    ...t,
    changed: iso(0),
    runs: t.runs.map((r: any) => ({ ...r, changed: iso(0) })),
  }));
  await opened(threads);
  await tick(0);
  const [t1] = store.threadsOf("p1").filter((t: any) => t.uuid === "t1");
  env.calls.length = 0;
  Object.assign(threads[1], { state: "ended", changed: iso(100) });
  threads.push({ ...thread("t4", "new"), changed: iso(100) });
  await signalled(1);
  expect([lists(), rounds()]).toEqual([0, 1]);
  expect(store.threadOf("t2").state).toBe("ended");
  expect(uuids("p1").slice(0, 2).sort()).toEqual(["t1", "t4"]); // the ended ones stand last
  expect(store.threadOf("t1")).toBe(t1);
});

test("at once for a project just selected; opened again without a change it is not read", async () => {
  await opened([thread("t1", "ended"), thread("t2", "ended", { project: "p2" })]);
  await tick(0);
  open("p2", 1);
  await tick(1);
  expect(uuids("p2")).toEqual(["t2"]);
  expect(lists()).toBe(2);
  open("p1", 2);
  await tick(2);
  open("p1", 3);
  await tick(3);
  expect(reads()).toBe(2);
  store.requestThreads();
  await tick(4);
  await tick(5);
  expect([lists(), rounds()]).toEqual([2, 1]);
});

test("a project not in front is stale and read when opened, also when another was in front", async () => {
  const threads = [thread("t1"), thread("t2", "running", { project: "p2" })];
  await opened(threads);
  await tick(0);
  open("p2", 1);
  await tick(1);
  env.calls.length = 0;
  threads.push(thread("t3", "new"));
  await signalled(2);
  expect(rounds()).toBe(1); // p2's
  expect(uuids("p1")).toEqual(["t1"]);
  open("p1", 3);
  await tick(3);
  expect([lists(), rounds()]).toEqual([0, 2]);
  expect(uuids("p1").sort()).toEqual(["t1", "t3"]);
  await tick(4);
  expect(rounds()).toBe(2);
});

test("one that comes back from Herdr's terminals is read when stale", async () => {
  await read([thread("t1")]);
  show(null);
  env.calls.length = 0;
  await signalled(1);
  expect(reads()).toBe(0);
  show("project"); // Herdr showed it, nobody opened it
  await tick(2);
  expect(rounds()).toBe(1);
  await tick(3);
  expect(rounds()).toBe(1);
});

test("a full read drops a thread gone from the server; a signal does not", async () => {
  const threads = [thread("t1"), thread("t2")];
  await read(threads);
  threads.pop();
  await signalled(1);
  expect(uuids("p1").sort()).toEqual(["t1", "t2"]);
  stale.invalidate();
  await tick(2);
  expect(uuids("p1")).toEqual(["t1"]);
});

test("after Refresh a project opened later loses its deleted threads", async () => {
  const threads = [thread("t1"), thread("t2"), thread("t9", "running", { project: "p2" })];
  await read(threads);
  open("p2", 1);
  await tick(1);
  threads.splice(1, 1);
  stale.invalidate();
  await tick(2);
  open("p1", 3);
  await tick(3);
  expect(uuids("p1")).toEqual(["t1"]);
  // likewise when no project was in front
  show(null);
  threads.shift();
  stale.invalidate();
  await tick(4);
  show("project");
  await tick(5);
  expect(uuids("p1")).toEqual([]);
});

test("a read under way when Refresh comes does not keep a deleted thread", async () => {
  const threads = [thread("t1"), thread("t2")];
  await read(threads);
  let release = () => {};
  const gate = new Promise<void>((ok) => {
    release = ok;
  });
  const real = env.fetch;
  env.fetch = async (url: string, o?: any) => {
    const answer = await real(url, o);
    await gate;
    return answer;
  };
  await signalled(1);
  env.fetch = real;
  show(null);
  threads.pop();
  stale.invalidate();
  await tick(2);
  release();
  await flush(6);
  show("project");
  await tick(3);
  expect(uuids("p1")).toEqual(["t1"]);
});

test("a round that changes no thread redraws nothing", async () => {
  await read([thread("t1")]);
  await signalled(1);
  const before = version();
  await signalled(2);
  expect(version()).toBe(before);
});

test("a thread ended here is read at once, beside a hanging round", async () => {
  const threads = [thread("t1")];
  await read(threads);
  const heal = intercept("/bb_thread/", () => new Promise(() => {}));
  await signalled(1);
  heal();
  threads[0] = thread("t1", "ended");
  store.requestThreads();
  void stale.serveAsked();
  await flush(4);
  expect(store.threadOf("t1").state).toBe("ended");
});

test("a failed read keeps the rows and waits for Retry or for being opened again", async () => {
  await read([thread("t1")]);
  const heal = intercept("/bb_thread/", broken);
  await signalled(1);
  expect(uuids("p1")).toEqual(["t1"]);
  expect(store.stateOf("p1").error.message).toBe("HTTP 500: bb_thread/bb_thread");
  env.calls.length = 0;
  for (let s = 2; s <= 12; s++) await tick(s);
  expect(fetched()).toEqual([]);
  heal();
  open("p1", 13);
  await tick(13);
  expect(store.stateOf("p1")).toEqual({ loaded: true, error: null });
  expect(rounds()).toBe(1);
});

test("a first read that fails is not repeated until the project is opened again", async () => {
  await opened([thread("t1")]);
  const heal = intercept("/bb_thread/", broken);
  await tick(0);
  env.calls.length = 0;
  for (let s = 1; s <= 5; s++) await tick(s);
  expect(fetched()).toEqual([]);
  heal();
  open("p1", 6);
  await tick(6);
  expect(uuids("p1")).toEqual(["t1"]);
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
  await tick(0);
  project.selectProject("p2");
  await tick(1);
  expect(uuids("p2")).toEqual(["t2"]);
  release();
  await flush(4);
  expect(uuids("p2")).toEqual(["t2"]);
});

test("a request during a read has one of its own, and the older answer is dropped", async () => {
  const threads = [thread("t1")];
  await opened(threads);
  let release = () => {};
  const real = env.fetch;
  env.fetch = async (url: string, o?: any) => {
    const answer = await real(url, o);
    await new Promise<void>((ok) => {
      const before = release;
      release = () => {
        before();
        ok();
      };
    });
    return answer;
  };
  await tick(0);
  env.fetch = real;
  threads[0] = thread("t1", "ended");
  store.requestThreads();
  await tick(1);
  expect(store.threadOf("t1").state).toBe("ended");
  release();
  await flush(10);
  expect(store.threadOf("t1").state).toBe("ended");
});

test("an overtaken round that fails leaves the newer read alone", async () => {
  const threads = [thread("t1")];
  await read(threads);
  let fail = () => {};
  const heal = intercept(
    "/bb_thread/",
    () =>
      new Promise((_ok, no) => {
        fail = () => no(new Error("gone"));
      }),
  );
  await signalled(1);
  heal();
  let answer = () => {};
  const real = env.fetch;
  env.fetch = async (url: string, o?: any) => {
    await new Promise<void>((ok) => {
      const before = answer;
      answer = () => {
        before();
        ok();
      };
    });
    return real(url, o);
  };
  store.requestThreads();
  await tick(2);
  fail();
  await flush(4);
  expect(store.stateOf("p1").error).toBeNull();
  env.fetch = real;
  answer();
  await flush(10);
  expect(store.stateOf("p1")).toEqual({ loaded: true, error: null });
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
  await tick(0);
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

test("a second failure after a reopen shows its own reason", async () => {
  const threads = [failed("t1")];
  const reasons = ["No agent x", "Update the runner"];
  await opened(threads, { bakers_thread_read: () => ({ reason: reasons.shift() }) });
  await tick(0);
  expect(store.reasonFor("t1")).toBe("No agent x");
  const second = { id: "r2", n: 2, state: "failed" };
  threads[0] = thread("t1", "ended", { runs: [...threads[0].runs, second] });
  await signalled(1);
  await flush(4);
  expect(store.reasonFor("t1")).toBe("Update the runner");
  expect(asked()).toHaveLength(2);
});

test("labels: read once per project, again when asked; a failure is told", async () => {
  await opened([], { jsonapi: { catalog: { labels: ["agent:claude", "idea"] } } });
  const labelReads = () => fetched().filter((u) => u.includes("/bb_term/label?")).length;
  const before = labelReads();
  expect(store.labelsOf("p1")).toEqual({ labels: [], error: null, loaded: false });
  await tick(0);
  await signalled(30);
  expect(labelReads() - before).toBe(1);
  expect(store.labelsOf("p1")).toEqual({ labels: ["agent:claude"], error: null, loaded: true });
  const heal = intercept("/bb_term/", broken);
  stale.invalidate();
  await tick(31);
  expect(store.labelsOf("p1")).toMatchObject({ labels: ["agent:claude"], loaded: true });
  expect(store.labelsOf("p1").error.message).toBe("HTTP 500: bb_term/label");
  heal();
  store.requestThreads();
  await tick(32);
  expect(store.labelsOf("p1")).toMatchObject({ labels: ["agent:claude"], error: null });
});

test("the threads are read by the window's own tasks", async () => {
  await opened([thread("t1")]);
  const task = all("window.task").find((t: any) => t.id === "thread.opened");
  expect(task.every).toBe(1000);
  task.run();
  await stale.serveAsked();
  await flush(4);
  expect(uuids("p1")).toEqual(["t1"]);
  expect(all("window.task").some((t: any) => t.id === "thread.refresh")).toBe(false);
});

test("with the server's list only the named threads are read, and a deleted one goes", async () => {
  const threads = [thread("t1"), thread("t2"), thread("t3")];
  await opened(threads);
  const names = changeList();
  await tick(0);
  await signalled(1); // learns the number
  const t1 = store.threadOf("t1");
  Object.assign(threads[1], { title: "renamed" });
  names.push(["bb_thread", "t2"], ["bb_thread", "t3", "deleted"]);
  env.calls.length = 0;
  await signalled(2);
  expect([lists(), rounds()]).toEqual([0, 0]);
  expect(uuids("p1").sort()).toEqual(["t1", "t2"]);
  expect(store.threadOf("t2").title).toBe("renamed");
  expect(store.threadOf("t1")).toBe(t1);
});

test("a deleted thread goes from a project not in front too, and is told once", async () => {
  await opened([thread("t1"), thread("t2")]);
  await tick(0);
  show(null);
  const before = version();
  store.drop({ threads: ["t2", "other"] });
  expect(uuids("p1")).toEqual(["t1"]);
  expect(version()).toBe(before + 1);
  store.drop({ threads: ["t2"] });
  store.drop({ tickets: ["t1"] });
  expect(version()).toBe(before + 1);
});

/** The open project with the number of the server's list known; what is pushed is named from now on. */
async function openedListed(threads: any[]) {
  await opened(threads);
  const names = changeList();
  await tick(0);
  await signalled(1);
  env.calls.length = 0;
  return names;
}

test("a run that changed alone has its thread read", async () => {
  const threads = [thread("t1"), thread("t2")];
  const names = await openedListed(threads);
  threads[0].runs = [{ ...threads[0].runs[0], runtime: "sandbox" }];
  names.push(["bb_run", "r-t1"]);
  await signalled(2);
  expect(store.threadOf("t1").run.runtime).toBe("sandbox");
});

test("a round that names one thread does not pass over what another read still owes", async () => {
  const threads: any[] = [thread("t1"), thread("t2")].map((t) => ({ ...t, changed: iso(0) }));
  const names = await openedListed(threads);
  show(null);
  Object.assign(threads[0], { title: "while away", changed: iso(100) });
  names.push(["bb_thread", "t1"]);
  await signalled(2); // only marked
  show("project");
  Object.assign(threads[1], { title: "in front", changed: iso(100) });
  names.push(["bb_thread", "t2"]);
  stale.written();
  setSystemTime(new Date(START + 3000));
  void stale.serve(); // before the look that reads a stale project
  await flush(4);
  expect([store.threadOf("t1").title, store.threadOf("t2").title]).toEqual([
    "while away",
    "in front",
  ]);
});

test("a thread deleted while an older read is open does not come back with it", async () => {
  const names = await openedListed([thread("t1"), thread("t2")]);
  const real = env.fetch;
  let answer = () => {};
  const held = new Promise<void>((ok) => {
    answer = ok;
  });
  env.fetch = async (url: string, o?: any) => {
    const r = await real(url, o);
    await held;
    return r;
  };
  stale.invalidate("threads", "p1");
  await tick(2);
  names.push(["bb_thread", "t2", "deleted"]);
  await signalled(3);
  answer();
  await flush(4);
  expect(uuids("p1")).toEqual(["t1"]);
});

test("a failure is over with the next signal, also when nothing changed", async () => {
  await openedListed([thread("t1")]);
  const real = env.fetch;
  env.fetch = async () => {
    throw new Error("down");
  };
  stale.invalidate("threads", "p1");
  await tick(2);
  expect(store.stateOf("p1").error).not.toBeNull();
  env.fetch = real;
  await signalled(3);
  expect(store.stateOf("p1").error).toBeNull();
});

test("a held thread that fails or stops is revealed, one that is resolved is not", async () => {
  const end = (id: string, state: string, n = 1) =>
    thread(id, "ended", { runs: [{ id: `r-${id}-${n}`, n, state, closed: true }] });
  const threads = [
    thread("waits", "waiting"),
    thread("runs"),
    thread("new", "new"),
    thread("done"),
    end("before", "failed"),
  ];
  await read(threads);
  const revealed = () => threads.map((t) => t.id).filter((id) => store.isRevealed(id));
  expect(revealed()).toEqual([]); // the first read tells no news
  threads[0] = end("waits", "expired");
  threads[1] = end("runs", "failed");
  threads[2] = end("new", "failed");
  threads[3] = end("done", "cancelled");
  await signalled(1);
  expect(revealed()).toEqual(["waits", "runs", "new"]);
  store.hideRevealed();
  expect(revealed()).toEqual([]);
});

test("a thread whose run is read as failed only after its end is revealed", async () => {
  // threads and runs are two requests: the first may show the end before the run's
  const end = (id: string, state: string, closed: boolean) =>
    thread(id, "ended", { runs: [{ id: `r-${id}`, n: 1, state, closed }] });
  const threads = [end("fails", "running", false), end("resolved", "running", false)];
  await read(threads);
  threads[0] = end("fails", "failed", true);
  threads[1] = end("resolved", "cancelled", true);
  await signalled(1);
  expect(threads.map((t) => store.isRevealed(t.id))).toEqual([true, false]);
});

test("a thread resolved long ago is not revealed when its runner is deleted", async () => {
  const threads = [thread("a", "ended", { runs: [{ id: "r1", n: 1, state: "done" }] })];
  await read(threads);
  threads[0] = { ...threads[0], runner: null };
  await signalled(1);
  expect(store.isRevealed("a")).toBe(false);
});

test("a thread revealed by its reopening hides again once it is resolved", async () => {
  const threads = [thread("a", "ended")];
  await read(threads);
  store.reveal("a");
  threads[0] = thread("a", "waiting");
  await signalled(1);
  expect(store.isRevealed("a")).toBe(true);
  threads[0] = thread("a", "ended");
  await signalled(2);
  expect(store.isRevealed("a")).toBe(false);
});
