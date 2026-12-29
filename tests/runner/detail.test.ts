// The runner in the overlay: what it shows, autostart, start, and a stop confirmed in place.
import { beforeEach, expect, test } from "bun:test";
import { type World, world } from "../fixtures/runners";
import { resetMod } from "../fixtures/shop";
import { click, env, find, flush, reset, texts, tools } from "../harness";

const store: any = await import("../../mods/bakers/runner/store.js");
const View: any = await import("../../mods/bakers/runner/view/detail.js");

beforeEach(() => {
  reset();
  resetMod();
});

async function detail(id: string, extra: any = {}) {
  const w: World = world(extra);
  await store.load();
  const view = new View.default({ id, focus() {} });
  return { w, root: () => view.render(), view };
}
const field = (root: any, k: string) => texts(find(root, `field-${k}`));

test("online, assignment, autostart, folder, and Start or Stop", async () => {
  const off = (await detail("c1")).root();
  expect(texts(find(off, "runner-status"))).toContain("Offline");
  expect(texts(find(off, "runner-start"))).toEqual(["Start runner"]);
  expect(find(off, "runner-stop")).toBeUndefined();
  expect(field(off, "assignment")).toEqual([
    "Assignment",
    "As its machine",
    "Allowed",
    "Not allowed",
  ]);
  expect(field(off, "folder")).toEqual(["Folder", "/projects/acme-shop"]);
  expect(field(off, "machine")).toEqual(["Machine", "cw-framework", "Connected as worker"]);
  expect(field(off, "autostart")).toEqual([
    "Autostart",
    "On",
    "Off",
    "With the bakers daemon, an offline runner starts within 30 seconds, and after each boot or login.",
  ]);
  const on = (await detail("c2")).root();
  expect(texts(find(on, "runner-status"))).toContain("Online");
  expect(texts(find(on, "runner-stop"))).toEqual(["Stop runner"]);
  expect(field(on, "assignment")[1]).toBe("Not reported by bakers");
});

test("another's runner is read only with the reason, and its button is off", async () => {
  const root = (await detail("c3")).root();
  const start = find(root, "runner-start");
  expect(start.calls.disabled).toEqual([true]);
  expect(start.calls.on_click).toBeUndefined();
  expect(texts(root)).toContain("Only pg can start it");
  expect(field(root, "autostart")).toEqual(["Autostart", "Off", "Only pg can change it"]);
});

test("autostart is saved with its tool, read back, and shows the server's value", async () => {
  const d = await detail("c1", { bakers_conductor_update: {} });
  expect(find(d.root(), "field-autostart-off").calls.selected).toEqual([true]);
  click(find(d.root(), "field-autostart-on"));
  await flush();
  expect(tools()).toEqual([["bakers_conductor_update", { conductor: "c1", autostart: true }]]);
  // the server kept false: that is what shows, whatever was clicked
  await store.serveRequested();
  expect(find(d.root(), "field-autostart-off").calls.selected).toEqual([true]);
  d.w.runners[0].autostart = true;
  click(find(d.root(), "field-autostart-on"));
  await flush();
  await store.serveRequested();
  expect(find(d.root(), "field-autostart-on").calls.selected).toEqual([true]);
  expect(field(d.root(), "autostart")).toContain("Saved");
});

test("a refusal of autostart shows the server's words", async () => {
  const d = await detail("c1", {
    bakers_conductor_update: new Error("Only the owner may change it."),
  });
  click(find(d.root(), "field-autostart-on"));
  await flush();
  expect(field(d.root(), "autostart")).toContain("Only the owner may change it.");
});

test("Start runner asks the window for the start and shows it, then its failure", async () => {
  const d = await detail("c1");
  click(find(d.root(), "runner-start"));
  await flush();
  expect(d.w.started).toEqual([]);
  expect(texts(find(d.root(), "runner-status"))).toContain("Starting…");
  expect(find(d.root(), "runner-start").calls.disabled).toEqual([true]);
  d.w.runner = async () => ({ code: 1, stdout: "", stderr: "no heartbeat" });
  await store.serveJobs();
  expect(texts(find(d.root(), "runner-status"))).toContain("Could not start: no heartbeat");
  expect(find(d.root(), "runner-start").calls.on_click).toBeDefined();
});

const busy = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    id: `t${i}`,
    identifier: ["SHOP-41", "SHOP-56"][i],
    title: "x",
    state: "working",
    runs: [{ id: `r${i}`, state: "running", runner: "c2" }],
  }));

test("Stop names the active tickets in place, opens no overlay, and runs only after Stop runner", async () => {
  const d = await detail("c2", { jsonapi: { tickets: busy(2) } });
  click(find(d.root(), "runner-stop"));
  expect(find(d.root(), "runner-stop-yes").calls.disabled).toEqual([true]); // still reading
  await flush();
  const ask = find(d.root(), "runner-stop-ask");
  expect(texts(ask)).toEqual([
    "2 runs are active: SHOP-41, SHOP-56. Their agents keep running but cannot push or use the bakers tools until the runner runs again. No new ticket is picked up.",
    "Stop runner",
    "Keep running",
  ]);
  expect(env.calls.some((c) => c.fn === "openOverlay")).toBe(false);
  expect(store.getRunners().job("c2")).toBeNull();
  click(find(d.root(), "runner-stop-no"));
  expect(find(d.root(), "runner-stop-ask")).toBeUndefined();
  expect(store.getRunners().job("c2")).toBeNull();
  click(find(d.root(), "runner-stop"));
  await flush();
  click(find(d.root(), "runner-stop-yes"));
  expect(store.getRunners().job("c2")).toMatchObject({ kind: "stop", state: "running" });
  expect(texts(find(d.root(), "runner-status"))).toContain(
    "Stopping, it finishes its queued steps",
  );
});

test("Stop with one run, none, or unreadable runs says so", async () => {
  const one = await detail("c2", { jsonapi: { tickets: busy(1) } });
  click(find(one.root(), "runner-stop"));
  await flush();
  expect(texts(find(one.root(), "runner-stop-ask"))[0]).toStartWith(
    "1 run is active: SHOP-41. Its agent keeps running but cannot push",
  );
  const none = await detail("c2", { jsonapi: { tickets: [] } });
  click(find(none.root(), "runner-stop"));
  await flush();
  expect(texts(find(none.root(), "runner-stop-ask"))[0]).toBe(
    "No run is active. No new ticket is picked up until the runner runs again.",
  );
  const bad = await detail("c2");
  env.fetch = async () => {
    throw new Error("network down");
  };
  click(find(bad.root(), "runner-stop"));
  await flush();
  expect(texts(find(bad.root(), "runner-stop-ask"))[0]).toContain(
    "Its active runs could not be read",
  );
  expect(find(bad.root(), "runner-stop-yes").calls.on_click).toBeDefined();
});

test("a runner that is gone says so", async () => {
  expect(texts((await detail("nope")).root())).toEqual(["This runner is not known."]);
});

test("while a change is saved the choices are off, so none is dropped unsaid", async () => {
  const d = await detail("c1", { bakers_conductor_update: {} });
  const cli = env.exec;
  let release = () => {};
  const gate = new Promise<void>((r) => {
    release = r;
  });
  env.exec = async (c, a, o) => {
    await gate;
    return cli(c, a, o);
  };
  click(find(d.root(), "field-autostart-on"));
  await flush(3);
  d.view.show("c2");
  const off = find(d.root(), "field-autostart-off");
  expect(off.calls.on_click).toBeUndefined();
  expect(off.calls.disabled).toEqual([true]);
  expect(field(d.root(), "autostart")).toContain("Another change is being saved…");
  release();
  await flush();
  expect(find(d.root(), "field-autostart-off").calls.on_click).toBeDefined();
});

test("while it is not known who you are, a field says that, not another owner", async () => {
  const { whyLocked }: any = await import("../../mods/bakers/runner/model.js");
  const text = "Who you are in bakers is not known yet";
  expect(whyLocked("autostart", { owner: { uuid: "u", name: "me" } }, null)).toBe(text);
  expect(whyLocked("autostart", { owner: null }, null)).toBe(text);
});

test("autostart the server does not tell is not shown as Off", async () => {
  const d = await detail("c3");
  d.w.runners[2].autostart = null;
  await store.load();
  expect(field(d.root(), "autostart")[1]).toBe("Not reported by bakers");
});

test("the runners of a project: only its own, with their state; a click opens the overlay", async () => {
  const { RUNNERS } = await import("../fixtures/runners");
  const registry: any = await import("../../mods/bakers/core/registry.js");
  const { related }: any = await import("../../mods/bakers/ui/components/related.js");
  const def = registry.get("manage.related", "project-runners");
  expect([def.of, def.order, def.retry]).toEqual(["projects", 0, ["manage.refresh"]]);
  expect(def.state()).toEqual({ loaded: false, error: null });
  world({
    jsonapi: {
      projects: [
        { id: "p1", name: "acme-shop", key: "ACMESHOP", workspace: { id: "w1", name: "acme" } },
        { id: "p2", name: "acme-api", key: "ACMEAPI", workspace: { id: "w1", name: "acme" } },
      ],
      runners: [RUNNERS[0], { ...RUNNERS[1], project: "p2" }, RUNNERS[2]],
    },
  });
  await store.load();
  expect(def.state()).toEqual({ loaded: true, error: null });
  const list = () =>
    related("projects", "p2").find((el: any) => el.calls.id[0] === "related-project-runners");
  expect(texts(list())).toEqual(["Runners", "cw-macbook · acme-shop", "online"]);
  click(find(list(), "related-c2"));
  await flush();
  const spec = env.calls.find((c) => c.fn === "openOverlay")?.args[0] as any;
  expect(spec.props).toEqual({ view: "shell.manage", list: "runners", id: "c2" });
  env.fetch = async () => new Response("nope", { status: 500 });
  await store.load();
  expect(texts(list())).toEqual([
    "Runners",
    "HTTP 500: bb_conductor/bb_conductor",
    "Retry",
    "cw-macbook · acme-shop",
    "online",
  ]);
});
