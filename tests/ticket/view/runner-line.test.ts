// The ticket's runner in the panel: online or offline, why the ticket waits, and Start runner.
import { beforeEach, expect, test } from "bun:test";
import { MACHINES, RUNNERS, world } from "../../fixtures/runners";
import { sshHome } from "../../fixtures/ssh-home";
import { activeSpace, resetMod } from "../../fixtures/shop";
import { click, env, find, flush, load, mount, reset, runs, texts } from "../../harness";

const store: any = await import("../../../mods/bakers/runner/store.js");
const adds: any = await import("../../../mods/bakers/machine/store.js");
const machines: any = await import("../../../mods/bakers/machine/state.js");
const projects: any = await import("../../../mods/bakers/project/state.js");
const { bakersLayout }: any = await import("../../../scripts/layout.js");
const herdrMain = await Bun.file(new URL("../../fixtures/herdr-main.json", import.meta.url)).json();

beforeEach(() => {
  reset();
  resetMod();
});

async function panel(ticket: any = {}, more: any[] = [], jsonapi: any = {}) {
  activeSpace();
  const w = world({
    jsonapi: {
      tickets: [
        { id: "t1", identifier: "SHOP-1", title: "x", state: "working", runner: "c1", ...ticket },
        ...more,
      ],
      ...jsonapi,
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

test("off with the reason, the same machine text as in the project", async () => {
  const p = await panel();
  env.machines = [{ name: "cw-framework", layout: "unavailable" }];
  const text = machines.connectionTo("m1").text;
  expect(text).toBe("Not reachable: Herdr cannot reach it");
  expect(line(p.root())).toContain(`cw-framework: ${text}`);
  expect(find(p.root(), "ticket-runner-start").calls.on_click).toBeUndefined();
});

const SHOP = [{ id: "p1", name: "acme-shop", key: "ACMESHOP", workspace: null }];

test("its name and Open beside Runner open its project; the value opens the picker", async () => {
  const p = await panel({}, [], { projects: SHOP });
  await projects.loadChoices();
  env.layout = bakersLayout(structuredClone(herdrMain));
  const opened = () =>
    env.calls.filter((c) => c.fn === "openOverlay").map((c) => (c.args[0] as any).props);
  for (const id of ["ticket-runner-name", "runner-open"]) {
    env.shared["bakers.project"] = null;
    env.calls.length = 0;
    click(find(p.root(), id));
    await flush();
    expect(env.shared["bakers.project"]).toBe("p1");
    expect(runs()).toContainEqual(["layout.select", { stack: "center", child: "detail-project" }]);
    expect(opened()).toEqual([]);
  }
  click(find(p.root(), "value-conductor_id"));
  expect(opened().at(-1)).toMatchObject({ view: "ticket.field-picker", field: "conductor_id" });
});

test("a runner whose project is not among the readable ones is plain text, without Open", async () => {
  const away = { projects: SHOP, runners: [{ ...RUNNERS[0], project: "p9" }] };
  const p = await panel({}, [], away);
  await projects.loadChoices();
  const name = find(p.root(), "ticket-runner-name");
  expect(texts(name)).toEqual(["cw-framework · acme-shop"]);
  expect(name.calls.on_click).toBeUndefined();
  expect(name.calls.cursor_pointer).toBeUndefined();
  expect(find(p.root(), "runner-open")).toBeUndefined();
  expect(find(p.root(), "value-conductor_id").calls.on_click).toBeDefined();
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

const FW = "0b7c1f0e-1111-4222-8333-444455556666";
/** The panel of a ticket whose runner is on cw-framework, which Herdr does not have. */
async function away() {
  activeSpace();
  world({
    jsonapi: {
      tickets: [{ id: "t1", identifier: "SHOP-1", title: "x", state: "working", runner: "c1" }],
      runners: [{ ...RUNNERS[0], status: "online", machineId: FW }],
      machines: [{ ...MACHINES[0], id: FW, address: "ssh://cw@fw" }],
    },
  });
  env.machines = [{ name: null, layout: "ready" }];
  await store.load();
  env.shared["bakers.selected"] = "SHOP-1";
  const copy = mount(await load("bakers/main.js"), { view: "ticket.context" });
  await flush();
  copy.render();
  await flush();
  return () => copy.render();
}

test("its machine is missing in Herdr: a button adds it, with Connecting and the reason it failed", async () => {
  const root = await away();
  const h = sshHome();
  h.put(h.config, "Include bakers-machines\n");
  await adds.follow();
  expect(texts(find(root(), "ticket-machine-add"))).toEqual(["Add cw-framework to Herdr"]);
  click(find(root(), "ticket-machine-add"));
  await flush();
  expect(line(root())).toContain("Connecting…");
  expect(find(root(), "ticket-machine-add").calls.on_click).toBeUndefined();
  env.hc = () => ({ code: 1, stdout: "", stderr: '{"error":{"message":"cannot reach it"}}' });
  await adds.serveAdds();
  expect(line(root())).toContain("cannot reach it");
  expect(find(root(), "ticket-machine-add").calls.on_click).toBeDefined();
  h.remove();
});

test("its machine is in Herdr: no such button", async () => {
  const p = await panel();
  expect(find(p.root(), "ticket-machine-add")).toBeUndefined();
});
