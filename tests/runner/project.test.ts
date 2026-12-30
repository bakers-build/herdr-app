// The runners of the open project: start, stop with a question in place, autostart and assignment.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { RUNNERS, type World, world } from "../fixtures/runners";
import { resetMod } from "../fixtures/shop";
import { click, env, find, flush, reset, texts, tools } from "../harness";

const store: any = await import("../../mods/bakers/runner/store.js");
const { get }: any = await import("../../mods/bakers/core/registry.js");
const { related }: any = await import("../../mods/bakers/ui/components/related.js");

beforeEach(() => {
  reset();
  resetMod();
});
afterEach(() => setSystemTime());

/** The view as the project panel holds it: told the project before each draw. */
async function list(extra: any = {}) {
  const w: World = world(extra);
  await store.load();
  const View = get("route", "runner.project").view;
  const view = new View({ view: "runner.project" });
  const shown = { project: "p1" };
  const root = () => {
    view.show(shown.project);
    return view.render();
  };
  return { w, view, root, shown };
}
async function unfolded(id: string, extra: any = {}) {
  const l = await list(extra);
  click(find(l.root(), `runner-${id}-name`));
  return l;
}
const runner = (root: any, id: string) => texts(find(root, `runner-${id}`));
const field = (root: any, k: string) => texts(find(root, `field-${k}`));

const busy = (...tickets: string[]) =>
  tickets.map((identifier, i) => ({
    id: `t${i}`,
    identifier,
    title: "x",
    state: "working",
    runs: [{ id: `r${i}`, state: "running", runner: "c2" }],
  }));

test("each runner shows its name, state and the one button that applies", async () => {
  const root = (await list()).root();
  expect(runner(root, "c1")).toEqual(["cw-framework · acme-shop", "offline", "Start runner"]);
  expect(find(root, "runner-c1-stop")).toBeUndefined();
  expect(runner(root, "c2")).toEqual(["cw-macbook · acme-shop", "online", "Stop runner"]);
  expect(find(root, "runner-c2-start")).toBeUndefined();
});

test("only the project's runners are listed; without a project nothing is", async () => {
  const l = await list({ jsonapi: { runners: [RUNNERS[0], { ...RUNNERS[1], project: "p2" }] } });
  expect(find(l.root(), "runner-c2")).toBeUndefined();
  l.shown.project = "p2";
  expect(find(l.root(), "runner-c1")).toBeUndefined();
  expect(find(l.root(), "runner-c2")).toBeDefined();
  const View = get("route", "runner.project").view;
  expect(texts(new View({}).render())).toEqual([]);
});

test("settings are folded until the name is clicked", async () => {
  const { root } = await list();
  expect(find(root(), "field-c1-autostart")).toBeUndefined();
  click(find(root(), "runner-c1-name"));
  expect(field(root(), "c1-autostart")).toEqual([
    "Autostart",
    "On",
    "Off",
    "With the bakers daemon, an offline runner starts within 30 seconds, and after each boot or login.",
  ]);
  expect(field(root(), "c1-assignment")).toEqual([
    "Assignment",
    "As its machine",
    "Allowed",
    "Not allowed",
  ]);
  expect(find(root(), "field-c1-assignment-allow").calls.selected).toEqual([true]);
  expect(find(root(), "field-c2-autostart")).toBeUndefined();
  click(find(root(), "runner-c2-name"));
  expect(find(root(), "field-c1-autostart")).toBeDefined(); // more than one may be open
  expect(find(root(), "field-c2-autostart")).toBeDefined();
  click(find(root(), "runner-c1-name"));
  expect(find(root(), "field-c1-autostart")).toBeUndefined();
});

test("another project folds the settings", async () => {
  const l = await unfolded("c1");
  l.shown.project = "p2";
  l.root();
  l.shown.project = "p1";
  expect(find(l.root(), "field-c1-autostart")).toBeUndefined();
});

test("another's runner: button off with the reason, fields as text", async () => {
  const { root } = await unfolded("c3");
  const start = find(root(), "runner-c3-start");
  expect(start.calls.disabled).toEqual([true]);
  expect(start.calls.on_click).toBeUndefined();
  expect(runner(root(), "c3")).toContain("Only pg can start it");
  expect(field(root(), "c3-autostart")).toEqual(["Autostart", "Off", "Only pg can change it"]);
  expect(field(root(), "c3-assignment")).toContain("Only pg can change it");
  expect(find(root(), "field-c3-autostart-on")).toBeUndefined();
});

test("Start runner asks the window for the start and shows it, then its failure, at its own runner", async () => {
  const { w, root } = await list();
  click(find(root(), "runner-c1-start"));
  await flush();
  expect(w.started).toEqual([]);
  expect(runner(root(), "c1").filter((x) => x === "Starting…")).toHaveLength(1);
  expect(find(root(), "runner-c1-start").calls.disabled).toEqual([true]);
  w.runner = async () => ({ code: 1, stdout: "", stderr: "no heartbeat" });
  await store.serveJobs();
  expect(runner(root(), "c1")).toContain("Could not start: no heartbeat");
  expect(runner(root(), "c2").join()).not.toContain("Could not");
  expect(find(root(), "runner-c1-start").calls.on_click).toBeDefined();
});

test("Stop asks at its own runner; Keep running changes nothing", async () => {
  const { root } = await list({ jsonapi: { tickets: busy("SHOP-41", "SHOP-56") } });
  click(find(root(), "runner-c2-stop"));
  expect(find(root(), "runner-c2-ask-yes").calls.disabled).toEqual([true]); // still reading
  await flush();
  expect(texts(find(root(), "runner-c2-ask"))).toEqual([
    "2 runs are active: SHOP-41, SHOP-56. Their agents keep running but cannot push or use the bakers tools until the runner runs again. No new ticket is picked up.",
    "Stop runner",
    "Keep running",
  ]);
  expect(find(root(), "runner-c2-ask")).toBeDefined();
  expect(find(root(), "runner-c1-ask")).toBeUndefined();
  expect(env.calls.some((c) => c.fn === "openOverlay")).toBe(false);
  click(find(root(), "runner-c2-ask-no"));
  expect(find(root(), "runner-c2-ask")).toBeUndefined();
  expect(store.getRunners().job("c2")).toBeNull();
});

test("Stop runner in the question stops it and shows the progress", async () => {
  const { root } = await list({ jsonapi: { tickets: busy("SHOP-41") } });
  click(find(root(), "runner-c2-stop"));
  await flush();
  click(find(root(), "runner-c2-ask-yes"));
  expect(store.getRunners().job("c2")).toMatchObject({ kind: "stop", state: "running" });
  expect(find(root(), "runner-c2-ask")).toBeUndefined();
  expect(runner(root(), "c2")).toContain("Stopping, it finishes its queued steps");
});

test("Stop with one run, none, or unreadable runs says so", async () => {
  // returns no drawn node: a node answers any property, so await would take it for a promise
  const ask = async (extra: any, before = () => {}) => {
    const { root } = await list(extra);
    before();
    click(find(root(), "runner-c2-stop"));
    await flush();
    expect(find(root(), "runner-c2-ask-yes").calls.on_click).toBeDefined();
    return texts(find(root(), "runner-c2-ask"))[0];
  };
  expect(await ask({ jsonapi: { tickets: busy("SHOP-41") } })).toStartWith(
    "1 run is active: SHOP-41. Its agent keeps running but cannot push",
  );
  expect(await ask({ jsonapi: { tickets: [] } })).toBe(
    "No run is active. No new ticket is picked up until the runner runs again.",
  );
  const bad = await ask({}, () => {
    env.fetch = async () => {
      throw new Error("network down");
    };
  });
  expect(bad).toContain("Its active runs could not be read");
});

test("one question at a time", async () => {
  const online = { ...RUNNERS[0], status: undefined };
  const { root } = await list({ jsonapi: { runners: [online, RUNNERS[1]], tickets: [] } });
  click(find(root(), "runner-c2-stop"));
  await flush();
  click(find(root(), "runner-c1-stop"));
  await flush();
  expect(find(root(), "runner-c1-ask")).toBeDefined();
  expect(find(root(), "runner-c2-ask")).toBeUndefined();
});

test("another project ends the question", async () => {
  const l = await list({ jsonapi: { tickets: [] } });
  click(find(l.root(), "runner-c2-stop"));
  await flush();
  l.shown.project = "p2";
  l.root();
  l.shown.project = "p1";
  expect(find(l.root(), "runner-c2-ask")).toBeUndefined();
  expect(store.getRunners().job("c2")).toBeNull();
});

test("a runner that went offline is not asked about, nor when it is back", async () => {
  const { w, root } = await list({ jsonapi: { tickets: [] } });
  click(find(root(), "runner-c2-stop"));
  await flush();
  w.runners[1].status = "offline";
  await store.load();
  expect(runner(root(), "c2")).toContain("offline");
  expect(find(root(), "runner-c2-ask")).toBeUndefined();
  w.runners[1].status = undefined;
  await store.load();
  expect(runner(root(), "c2")).toContain("online");
  expect(find(root(), "runner-c2-ask")).toBeUndefined();
});

test("an answer older than 60 s is read again before anything stops", async () => {
  const start = Date.now();
  setSystemTime(start);
  const tickets: any[] = [];
  const { root } = await list({ jsonapi: { tickets } });
  click(find(root(), "runner-c2-stop"));
  await flush();
  expect(texts(find(root(), "runner-c2-ask"))[0]).toStartWith("No run is active.");
  tickets.push(...busy("SHOP-41"));
  setSystemTime(start + 61_000);
  click(find(root(), "runner-c2-ask-yes"));
  expect(store.getRunners().job("c2")).toBeNull();
  expect(find(root(), "runner-c2-ask-yes").calls.disabled).toEqual([true]);
  await flush();
  expect(texts(find(root(), "runner-c2-ask"))[0]).toStartWith("1 run is active: SHOP-41.");
  click(find(root(), "runner-c2-ask-yes"));
  expect(store.getRunners().job("c2")).toMatchObject({ kind: "stop" });
});

test("autostart is saved with its tool and shows the value read back", async () => {
  const { w, root } = await unfolded("c1", { bakers_conductor_update: {} });
  click(find(root(), "field-c1-autostart-on"));
  await flush();
  expect(tools()).toEqual([["bakers_conductor_update", { conductor: "c1", autostart: true }]]);
  // the server kept false: that is what shows, whatever was clicked
  await store.serveRequested();
  expect(find(root(), "field-c1-autostart-off").calls.selected).toEqual([true]);
  w.runners[0].autostart = true;
  click(find(root(), "field-c1-autostart-on"));
  await flush();
  await store.serveRequested();
  expect(find(root(), "field-c1-autostart-on").calls.selected).toEqual([true]);
  expect(field(root(), "c1-autostart")).toContain("Saved");
});

test("assignment is saved to the server's field", async () => {
  const { root } = await unfolded("c1");
  click(find(root(), "field-c1-assignment-forbid"));
  await flush();
  const write = env.calls.find((c) => c.fn === "exec" && (c.args[1] as string[]).includes("update"))
    ?.args[1];
  expect(write).toEqual([
    "dropsh",
    "update",
    "bb_conductor/bb_conductor/c1",
    "--json",
    'assignment="forbid"',
  ]);
});

test("a refusal shows the server's words and the old value, at its own field", async () => {
  const { root } = await unfolded("c1", {
    bakers_conductor_update: new Error("Only the owner may change it."),
  });
  click(find(root(), "runner-c2-name"));
  click(find(root(), "field-c1-autostart-on"));
  await flush();
  await store.serveRequested();
  expect(field(root(), "c1-autostart")).toContain("Only the owner may change it.");
  expect(find(root(), "field-c1-autostart-off").calls.selected).toEqual([true]);
  expect(field(root(), "c2-autostart")).not.toContain("Only the owner may change it.");
});

test("while a change is saved the choices are off, so none is dropped unsaid", async () => {
  const { root } = await unfolded("c1", { bakers_conductor_update: {} });
  click(find(root(), "runner-c2-name"));
  const cli = env.exec;
  let release = () => {};
  const gate = new Promise<void>((r) => {
    release = r;
  });
  env.exec = async (c, a, o) => {
    await gate;
    return cli(c, a, o);
  };
  click(find(root(), "field-c1-autostart-on"));
  await flush(3);
  const off = find(root(), "field-c2-autostart-off");
  expect(off.calls.on_click).toBeUndefined();
  expect(off.calls.disabled).toEqual([true]);
  expect(field(root(), "c2-autostart")).toContain("Another change is being saved…");
  release();
  await flush();
  expect(find(root(), "field-c2-autostart-off").calls.on_click).toBeDefined();
});

test("autostart and assignment the server does not tell are not shown as a value", async () => {
  const runners = [RUNNERS[0], RUNNERS[1], { ...RUNNERS[2], autostart: null }];
  const { w, root } = await unfolded("c3", { jsonapi: { runners } });
  w.runners[2].autostart = null;
  await store.load();
  expect(field(root(), "c3-autostart")[1]).toBe("Not reported by bakers");
  expect(field(root(), "c3-assignment")[1]).toBe("Not reported by bakers");
});

test("while it is not known who you are, a field says that, not another owner", async () => {
  const { whyLocked }: any = await import("../../mods/bakers/runner/model.js");
  const text = "Who you are in bakers is not known yet";
  expect(whyLocked("autostart", { owner: { uuid: "u", name: "me" } }, null)).toBe(text);
  expect(whyLocked("autostart", { owner: null }, null)).toBe(text);
});

test("the project's list draws the runners through this view, under its own state and Retry", async () => {
  const def = get("manage.related", "project-runners");
  expect([def.of, def.order, def.route, def.retry]).toEqual([
    "projects",
    0,
    "runner.project",
    ["runner.refresh"],
  ]);
  expect(get("action", "runner.refresh").run).toBe(store.requestLoad);
  expect(def.state()).toEqual({ loaded: false, error: null });
  const { view } = await list();
  const drawn = () =>
    related("projects", "p1", { "project-runners": view }).find(
      (el: any) => el.calls.id[0] === "related-project-runners",
    );
  expect(def.state()).toEqual({ loaded: true, error: null });
  expect(texts(drawn()).slice(0, 3)).toEqual(["Runners", "cw-framework · acme-shop", "offline"]);
  env.fetch = async () => new Response("nope", { status: 500 });
  await store.load();
  expect(texts(drawn()).slice(0, 4)).toEqual([
    "Runners",
    "HTTP 500: bb_conductor/bb_conductor",
    "Retry",
    "cw-framework · acme-shop",
  ]);
});
