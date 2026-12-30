import { beforeEach, expect, test } from "bun:test";
import {
  asCopy,
  counted,
  cx,
  env,
  flush,
  hostCall,
  liveCopy,
  reset,
  retire,
  runs,
} from "../harness";

const { _resetForTests, changed, follow, lasting, share, signal, takeWork, version }: any =
  await import("../../mods/bakers/core/signal.js");
const { mount } = await import("../harness");
const { default: Status } = await import("../../mods/bakers/shell/view/status.js");

beforeEach(() => {
  reset();
  _resetForTests();
});

test("a change between two waits is not missed", async () => {
  const v = version();
  signal();
  expect(await changed(v)).toBe(v + 1);
});

test("everyone who waits is told by one change", async () => {
  const v = version();
  const waits = [changed(v), changed(v)];
  signal();
  expect(await Promise.all(waits)).toEqual([v + 1, v + 1]);
});

test("signals in one turn wake a follower once", async () => {
  const c = cx();
  let n = 0;
  follow(c, () => n++);
  await flush();
  signal();
  signal();
  await flush();
  expect(n).toBe(1);
});

test("a change right after follow, before its loop ran, is not missed", async () => {
  let n = 0;
  follow(cx(), () => n++);
  signal();
  await flush();
  expect(n).toBe(1);
});

test("share signals only a different value", () => {
  share("bakers.x", { a: 1 });
  const v = version();
  share("bakers.x", { a: 1 });
  expect(version()).toBe(v);
  share("bakers.x", { a: 2 });
  expect(version()).toBe(v + 1);
  expect(env.shared["bakers.x"]).toEqual({ a: 2 });
  share("bakers.x", null);
  expect(env.shared["bakers.x"]).toBeNull();
});

test("a change made while following is followed too, then the loop rests", async () => {
  let n = 0;
  follow(cx(), () => {
    n++;
    share("bakers.x", "same"); // differs once
  });
  signal();
  await flush();
  expect(n).toBe(2);
  const v = version();
  await flush();
  expect([n, version()]).toEqual([2, v]);
});

test("the loop of a closed copy ends", async () => {
  let n = 0;
  asCopy("tab", () => follow(cx(), () => n++));
  signal();
  await flush();
  expect(n).toBe(1);
  retire("tab");
  signal();
  await flush();
  expect(n).toBe(1);
});

/** Mounts an overlay's copy and signals in its call, which closes it. */
async function overlaySignals() {
  asCopy("overlay", () => mount(class {}, { overlay: "overlay-1" }));
  await hostCall("overlay", () => signal());
  retire("overlay");
}

test("a follower an overlay woke goes on following once the overlay closed", async () => {
  let n = 0;
  follow(cx(), () => n++);
  await flush();
  await overlaySignals();
  signal();
  await flush();
  expect(n).toBe(2);
});

test("work goes on where it is, but from an overlay's call to the status block", async () => {
  const ran: string[] = [];
  follow(cx(), (c: any) => lasting(c, () => ran.push(liveCopy())));
  await flush();
  signal();
  await flush();
  expect(ran).toEqual(["test"]);
  expect(runs()).toEqual([]);
  asCopy("status", () => mount(Status, { view: "shell.status" }));
  await flush();
  ran.length = 0;
  await overlaySignals();
  expect(ran).toEqual([]);
  await flush();
  expect(ran).toEqual(["status"]);
});

test("work an overlay left is taken once, also without the command", async () => {
  let n = 0;
  await hostCall("overlay", () => {
    mount(class {}, { overlay: "overlay-1" });
    lasting(cx(), () => n++);
    lasting(cx(), () => n++);
  });
  expect(runs()).toEqual([["bakers.work"]]); // one command for all of it
  expect(n).toBe(0);
  takeWork(cx());
  takeWork(cx());
  expect(n).toBe(2);
});

const told = () => env.calls.filter((c) => c.fn === "notify").map((c) => c.args[0]);

test("a follower that throws says so once, redraws and goes on following", async () => {
  const { c, redraws } = counted();
  let n = 0;
  follow(c, () => {
    n++;
    if (n < 3) throw new Error("broken view");
  });
  for (let i = 0; i < 3; i++) {
    signal();
    await flush();
  }
  expect([n, redraws()]).toEqual([3, 3]);
  expect(told()).toEqual([{ title: "bakers: update failed", body: "broken view", level: "error" }]);
});

test("work that throws is told and does not stop the work after it", async () => {
  let n = 0;
  await hostCall("overlay", () => {
    mount(class {}, { overlay: "overlay-1" });
    lasting(cx(), () => {
      throw new Error("broken work");
    });
    lasting(cx(), () => n++);
  });
  takeWork(cx());
  expect(n).toBe(1);
  expect(told()).toEqual([{ title: "bakers: update failed", body: "broken work", level: "error" }]);
});
