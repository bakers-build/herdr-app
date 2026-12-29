// runner/repository: the runners the user sees, online by the CLI's rule, and their active runs.
import { beforeEach, expect, test } from "bun:test";
import { backend, resetMod } from "../fixtures/shop";
import { fetched, reset } from "../harness";

const repository: any = await import("../../mods/bakers/runner/repository.js");
const tickets: any = await import("../../mods/bakers/ticket/repository.js");
const { isOnline }: any = await import("../../mods/bakers/core/liveness.js");

beforeEach(() => {
  reset();
  resetMod();
});

const ago = (s: number) => new Date(Date.now() - s * 1000).toISOString();

test("every page is read, each runner with its machine, project, owner and folder", async () => {
  const runners = Array.from({ length: 55 }, (_, i) => ({
    id: `c${i}`,
    label: `box · shop ${i}`,
    name: i ? null : "qa",
    folder: "/projects/shop",
    autostart: true,
    assignment: "allow",
    machineId: "m1",
    owner: "u-me",
  }));
  backend({ jsonapi: { runners, machines: [{ id: "m1", name: "cw-framework" }] } });
  const all = await repository.listRunners();
  expect(all.length).toBe(55);
  expect(fetched().filter((u) => u.includes("/bb_conductor/")).length).toBe(2);
  expect(all[0]).toEqual({
    silent: false,
    uuid: "c0",
    label: "box · shop 0",
    name: "qa",
    status: "online",
    online: true,
    folder: "/projects/shop",
    autostart: true,
    assignment: "allow",
    machine: "m1",
    project: { uuid: "p1", name: "acme-shop" },
    owner: { uuid: "u-me", name: "Pascal Glass" },
    executor: null,
  });
});

test("a runner names its executor", async () => {
  backend({ jsonapi: { runners: [{ id: "c1", label: "box", executor: "herdr-core" }] } });
  expect((await repository.listRunners())[0].executor).toBe("herdr-core");
});

test("status online with an old heartbeat or a lapsed lease is offline, also in the ticket's Runner picker", async () => {
  backend({
    jsonapi: {
      runners: [
        { id: "c1", label: "crashed", last_seen: ago(601) },
        { id: "c2", label: "lapsed", lease: ago(5) },
        { id: "c3", label: "fine", last_seen: ago(590) },
        { id: "c4", label: "off", status: "offline" },
      ],
    },
  });
  const online = [false, false, true, false];
  expect((await repository.listRunners()).map((r: any) => r.online)).toEqual(online);
  expect((await tickets.listRunners("p1")).map((r: any) => r.online)).toEqual(online);
});

test("isOnline: a heartbeat of any age never seen is offline; no lease does not matter", () => {
  const now = Date.now();
  expect(isOnline({ status: "online", last_seen: null }, now)).toBe(false);
  expect(isOnline({ status: "online", last_seen: ago(1), lease_expires_at: null }, now)).toBe(true);
  expect(isOnline({ status: "online", last_seen: Math.floor(now / 1000) }, now)).toBe(true);
});

test("activeRuns: the runner's claimed and running runs with their ticket", async () => {
  const run = (id: string, state: string, runner: string) => ({ id, state, runner });
  const ticket = (n: number, runs: any[]) => ({
    id: `t${n}`,
    identifier: `SHOP-${n}`,
    title: "x",
    state: "working",
    runs,
  });
  backend({
    jsonapi: {
      tickets: [
        ticket(1, [run("r1", "running", "c1")]),
        ticket(2, [run("r2", "claimed", "c1"), run("r3", "done", "c1")]),
        ticket(3, [run("r4", "running", "c2")]),
      ],
    },
  });
  expect((await repository.activeRuns("c1")).map((r: any) => r.ticket)).toEqual([
    "SHOP-1",
    "SHOP-2",
  ]);
});
