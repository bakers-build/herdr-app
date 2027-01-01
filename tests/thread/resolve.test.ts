// Resolving a thread: asked first, never sent before the primary button.
import { beforeEach, expect, test } from "bun:test";
import { resetMod } from "../fixtures/shop";
import { read, terminalOf, thread, reread } from "../fixtures/threads";
import { click, env, fetched, find, flush, load, mount, reset, texts, tools } from "../harness";

const { get }: any = await import("../../mods/bakers/core/registry.js");

const { asked }: any = await import("../../mods/bakers/core/stale.js");
const { watchTask }: any = await import("../../mods/bakers/thread/watch.js");

beforeEach(() => {
  reset();
  resetMod();
});

const sent = () => tools().filter(([t]) => t === "bakers_thread_end");

/** The dialog Resolve... opens, for the thread "Fix the build". */
async function dialog(reply: any = {}, state = "running", o: any = {}) {
  env.terminals = [terminalOf("a")];
  await read([thread("a", state, { title: "Fix the build", ...o })], { bakers_thread_end: reply });
  await get("action", "thread.resolve").run("a");
  const spec = env.calls.find((c) => c.fn === "openOverlay")?.args[0] as any;
  expect(spec.props).toEqual({ view: "dialog", form: "thread-resolve", thread: "a" });
  return mount(await load("bakers/main.js"), { ...spec.props, overlay: "overlay-1" });
}
const closed = () => env.calls.some((c) => c.fn === "closeOverlay");

test("Resolve... asks first; Keep it running is the default and sends nothing", async () => {
  const d = await dialog();
  expect(texts(d.render())).toEqual([
    'Resolve "Fix the build"?',
    "Its runner closes the terminal. You can reopen the thread later.",
    "Resolve thread",
    "Keep it running",
  ]);
  expect(find(d.render(), "secondary").calls.font_weight).toEqual([600]); // the solid one
  click(find(d.render(), "secondary"));
  await flush();
  expect(closed()).toBe(true);
  expect(sent()).toEqual([]);
});

test("one that never ran cannot be reopened, and the question says so", async () => {
  const d = await dialog({}, "new");
  expect(texts(d.render())).toEqual([
    'Resolve "Fix the build"?',
    "It has not run yet, so it cannot be reopened later.",
    "Resolve thread",
    "Keep it",
  ]);
});

test("one that waits again after a reopening can be reopened later", async () => {
  const d = await dialog({}, "waiting", { runs: [{ id: "r1", n: 1, state: "cancelled" }] });
  expect(texts(d.render()).slice(1)).toEqual([
    "Its runner closes the terminal. You can reopen the thread later.",
    "Resolve thread",
    "Keep it",
  ]);
});

test("once resolved it is read again until its run is closed", async () => {
  const d = await dialog({}, "ended", {
    runs: [{ id: "r1", n: 1, state: "cancelled", closed: false }],
  });
  click(find(d.render(), "primary"));
  await flush();
  await reread();
  const task = watchTask();
  await task.run(Date.now() + 2000);
  expect(asked("threads", "p1")).toBe(false);
  await task.run(Date.now() + 3100);
  expect(asked("threads", "p1")).toBe(true);
});

test("Resolve thread resolves it and asks for a read", async () => {
  const d = await dialog();
  click(find(d.render(), "primary"));
  await flush();
  expect(sent()).toEqual([["bakers_thread_end", { thread: "a" }]]);
  expect(closed()).toBe(true);
  expect(asked("threads", "p1")).toBe(true);
  const before = fetched().length;
  await reread();
  expect(fetched().length).toBeGreaterThan(before);
});

test("the project whose thread it is gets read, also when another one is open by then", async () => {
  const d = await dialog();
  env.shared["bakers.project"] = "p2";
  click(find(d.render(), "primary"));
  await flush();
  expect([asked("threads", "p1"), asked("threads", "p2")]).toEqual([true, false]);
});

test("a refusal shows in the dialog, which stays", async () => {
  const d = await dialog(new Error("Only its owner may do this"));
  click(find(d.render(), "primary"));
  await flush();
  expect(texts(d.render())).toContain("Not resolved: Only its owner may do this");
  expect(closed()).toBe(false);
});
