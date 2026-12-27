// The ticket's runner in the panel: online or offline, why the ticket waits, and Start runner.
import { beforeEach, expect, test } from "bun:test";
import { world } from "../../fixtures/runners";
import { activeSpace, resetMod } from "../../fixtures/shop";
import { click, env, find, flush, load, mount, reset, texts } from "../../harness";

const store: any = await import("../../../mods/bakers/runner/store.js");
const machines: any = await import("../../../mods/bakers/machine/state.js");

beforeEach(() => {
  reset();
  resetMod();
});

async function panel(ticket: any = {}, more: any[] = []) {
  activeSpace();
  const w = world({
    jsonapi: {
      tickets: [
        { id: "t1", identifier: "SHOP-1", title: "x", state: "working", runner: "c1", ...ticket },
        ...more,
      ],
    },
  });
  await store.load();
  env.shared["bakers.selected"] = "SHOP-1";
  const copy = mount(await load("bakers/main.js"), { view: "ticket.context" });
  await flush();
  copy.render();
  await flush();
  return { w, root: () => copy.render() };
}
const line = (root: any) => texts(find(root, "ticket-runner"));
const WAITS = "The ticket waits until it runs.";

test("offline: its name, why the ticket waits, and Start runner; then online", async () => {
  const p = await panel();
  expect(line(p.root())).toEqual(["cw-framework · acme-shop", "offline", WAITS, "Start runner"]);
  click(find(p.root(), "ticket-runner-start"));
  expect(line(p.root())).toContain("Starting…");
  expect(find(p.root(), "ticket-runner-start").calls.disabled).toEqual([true]);
  p.w.runners[0].status = "online";
  await store.load();
  expect(line(p.root()).slice(0, 2)).toEqual(["cw-framework · acme-shop", "online"]);
  expect(line(p.root())).not.toContain(WAITS);
});

test("a failed start shows its words", async () => {
  const p = await panel();
  p.w.runner = async () => ({ code: 1, stdout: "", stderr: "no heartbeat" });
  click(find(p.root(), "ticket-runner-start"));
  await store.serveJobs();
  expect(line(p.root())).toContain("Could not start: no heartbeat");
});

test("in review, frozen, blocked or closed: offline, but the ticket does not wait for it", async () => {
  const open = { id: "t2", identifier: "SHOP-2", title: "y", state: "working" };
  for (const [ticket, more] of [
    [{ state: "review" }, []],
    [{ frozen: true }, []],
    [{ blocked_by: ["t2"] }, [open]],
    [{ state: "done", closed: true }, []],
  ] as [any, any[]][]) {
    reset();
    resetMod();
    const l = line((await panel(ticket, more)).root());
    expect(l.slice(0, 2)).toEqual(["cw-framework · acme-shop", "offline"]);
    expect(l).not.toContain(WAITS);
  }
});

test("off with the reason, the same machine text as in the overlay", async () => {
  const p = await panel();
  env.machines = [{ name: "cw-framework", layout: "unavailable" }];
  const text = machines.connectionTo("m1").text;
  expect(text).toBe("Not reachable: Herdr cannot reach it");
  expect(line(p.root())).toContain(`cw-framework: ${text}`);
  expect(find(p.root(), "ticket-runner-start").calls.on_click).toBeUndefined();
});

test("its name and Open beside Runner open it in the overlay; the value opens the picker", async () => {
  const p = await panel();
  const opened = () =>
    env.calls.filter((c) => c.fn === "openOverlay").map((c) => (c.args[0] as any).props);
  const manage = { view: "shell.manage", list: "runners", id: "c1" };
  click(find(p.root(), "ticket-runner-name"));
  click(find(p.root(), "runner-open"));
  await flush();
  expect(opened()).toEqual([manage, manage]);
  click(find(p.root(), "value-conductor_id"));
  expect(opened().at(-1)).toMatchObject({ view: "ticket.field-picker", field: "conductor_id" });
});

test("a runner nobody can read is not called offline", async () => {
  const p = await panel({ runner: "hidden" });
  expect(line(p.root())).toEqual(["Runner", "state not known"]);
});

test("the runners could not be read: offline, and Start is off with that reason", async () => {
  activeSpace();
  world({
    jsonapi: {
      tickets: [{ id: "t1", identifier: "SHOP-1", title: "x", state: "working", runner: "c1" }],
    },
  });
  const good = env.fetch;
  env.fetch = async () => {
    throw new Error("network down");
  };
  await store.load();
  env.fetch = good;
  env.shared["bakers.selected"] = "SHOP-1";
  const copy = mount(await load("bakers/main.js"), { view: "ticket.context" });
  await flush();
  copy.render();
  await flush();
  const root = copy.render();
  expect(line(root)).toContain("offline");
  expect(line(root).at(-1)).toContain("network down");
  const start = find(root, "ticket-runner-start");
  expect(start.calls.disabled).toEqual([true]);
  expect(start.calls.on_click).toBeUndefined();
});
