// Ending a thread: asked first, never sent before the primary button.
import { beforeEach, expect, test } from "bun:test";
import { resetMod } from "../fixtures/shop";
import { read, terminalOf, thread, reread } from "../fixtures/threads";
import { click, env, fetched, find, flush, load, mount, reset, texts, tools } from "../harness";

const { get }: any = await import("../../mods/bakers/core/registry.js");

const { asked }: any = await import("../../mods/bakers/core/stale.js");

beforeEach(() => {
  reset();
  resetMod();
});

const sent = () => tools().filter(([t]) => t === "bakers_thread_end");

/** The dialog End opens, for the thread "Fix the build". */
async function dialog(reply: any = {}) {
  env.terminals = [terminalOf("a")];
  await read([thread("a", "running", { title: "Fix the build" })], { bakers_thread_end: reply });
  await get("action", "thread.end").run("a");
  const spec = env.calls.find((c) => c.fn === "openOverlay")?.args[0] as any;
  expect(spec.props).toEqual({ view: "dialog", form: "thread-end", thread: "a" });
  return mount(await load("bakers/main.js"), { ...spec.props, overlay: "overlay-1" });
}
const closed = () => env.calls.some((c) => c.fn === "closeOverlay");

test("End asks first; Keep it running is the default and sends nothing", async () => {
  const d = await dialog();
  expect(texts(d.render())).toEqual([
    'End "Fix the build"?',
    "Its runner closes the terminal. An ended thread cannot start again.",
    "End thread",
    "Keep it running",
  ]);
  expect(find(d.render(), "secondary").calls.font_weight).toEqual([600]); // the solid one
  click(find(d.render(), "secondary"));
  await flush();
  expect(closed()).toBe(true);
  expect(sent()).toEqual([]);
});

test("End thread ends it and asks for a read", async () => {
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
  const d = await dialog(new Error("Only its owner may end it"));
  click(find(d.render(), "primary"));
  await flush();
  expect(texts(d.render())).toContain("Not ended: Only its owner may end it");
  expect(closed()).toBe(false);
});
