// runner/store: the runners and machines in memory, loaded by the window, asked for by overlays.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { resetMod } from "../fixtures/shop";
import { type World, world } from "../fixtures/runners";
import { env, fetched, flush, reset } from "../harness";

const store: any = await import("../../mods/bakers/runner/store.js");
const registry: any = await import("../../mods/bakers/core/registry.js");

let w: World;
beforeEach(() => {
  reset();
  resetMod();
  w = world();
});
afterEach(() => setSystemTime());

test("load reads the runners, the machines and who you are", async () => {
  await store.load();
  const s = store.getRunners();
  expect(s.runners.map((r: any) => r.uuid)).toEqual(["c1", "c2", "c3"]);
  expect(s.machines.length).toBe(3);
  expect(s.me).toEqual({ uuid: "u-me" });
  expect(s.error).toBeNull();
  expect(s.runner("c1").label).toBe("cw-framework · acme-shop");
  expect(s.machine("m1").name).toBe("cw-framework");
  expect(s.connection("m1")).toMatchObject({ state: "connected", herdr: "worker" });
  expect(s.connection("gone")).toBeNull();
});

test("a failed load keeps the rows and names the error; the next good one clears it", async () => {
  await store.load();
  const good = env.fetch;
  env.fetch = async () => {
    throw new Error("network down");
  };
  await store.load();
  const s = store.getRunners();
  expect(s.runners.map((r: any) => r.online)).toEqual([false, true, false]);
  expect(String(s.error.message)).toContain("network down");
  env.fetch = good;
  await store.load();
  expect(store.getRunners().error).toBeNull();
});

test("an overlay's request is read by the window task, not by the overlay", async () => {
  store.requestLoad();
  await flush();
  expect(fetched()).toEqual([]);
  const task = registry.all("window.task").find((t: any) => t.id === "runner.requested");
  expect(task.every).toBe(1000);
  await task.run();
  expect(store.getRunners().runners.length).toBe(3);
  const n = fetched().length;
  await task.run();
  expect(fetched().length).toBe(n);
  expect(registry.all("window.task").find((t: any) => t.id === "runner.load").every).toBe(60000);
});

test("a load open for 30 s counts as failed; its late answer still fills the rows", async () => {
  const now = Date.now();
  setSystemTime(new Date(now));
  const good = env.fetch;
  let release = () => {};
  const gate = new Promise<void>((r) => {
    release = r;
  });
  env.fetch = async (u, o) => {
    await gate;
    return good(u, o);
  };
  const open = store.load();
  await flush();
  setSystemTime(new Date(now + 31_000));
  await store.serveRequested();
  expect(String(store.getRunners().error.message)).toContain("30 s");
  release();
  await open;
  expect(store.getRunners().error).toBeNull();
  expect(store.getRunners().runners.length).toBe(3);
});

test("whyNoStart: another's runner, no folder, not connected, unverified match, in this order", async () => {
  await store.load();
  expect(store.whyNoStart("c3")).toBe("Only pg can start it");
  expect(store.whyNoStop("c3")).toBe("Only pg can stop it");
  expect(store.whyNoStart("c1")).toBeNull();
  expect(store.whyNoStart("nope")).toBe("This runner is not known");

  w.runners[0].folder = null;
  env.machines = [];
  await store.load();
  expect(store.whyNoStart("c1")).toBe("Its folder is not known");
  w.runners[0].folder = "/projects/acme-shop";
  await store.load();
  expect(store.whyNoStart("c1")).toBe("cw-framework: Not set up in Herdr");

  env.machines = [{ name: "cw-framework", layout: "ready" }]; // no identity readable there
  await store.load();
  expect(store.whyNoStart("c1")).toBe(
    "Herdr is not signed in to cw-framework as the user its runners run as",
  );
});

const NO_ID = "cw-framework: which machine this is could not be read: ssh: timed out";

test("a connected machine whose identity can no longer be read starts nothing until it answers", async () => {
  await store.load();
  const good = env.exec;
  env.exec = async (c, a, o: any) => {
    if (o?.on === "worker") throw new Error("ssh: timed out");
    return good(c, a, o);
  };
  await store.load();
  expect(store.whyNoStart("c1")).toBe(NO_ID);
  expect(store.whyNoStop("c1")).toBe(NO_ID);
  expect(store.getRunners().connection("m1").state).toBe("connected"); // still that machine
  env.exec = good;
  await store.load();
  expect(store.whyNoStart("c1")).toBeNull();
});

test("an identity that answers after the rows were drawn redraws them when it changes Start", async () => {
  await store.load();
  const good = env.exec;
  let fail = () => {};
  env.exec = (c, a, o: any) =>
    o?.on === "worker"
      ? new Promise((_, no) => {
          fail = () => no(new Error("ssh: timed out"));
        })
      : good(c, a, o);
  const open = store.load();
  await flush();
  const drawn = env.shared["bakers.runnersAt"];
  fail();
  await open;
  expect(store.whyNoStart("c1")).toBe(NO_ID);
  expect(env.shared["bakers.runnersAt"]).not.toBe(drawn);
});
