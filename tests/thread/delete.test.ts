// Deleting a thread: asked first, with what stays behind, and gone from the list at once.
import { beforeEach, expect, test } from "bun:test";
import { resetMod } from "../fixtures/shop";
import { read, reread, thread } from "../fixtures/threads";
import { click, env, fetched, find, flush, load, mount, reset, texts, tools } from "../harness";

const { perform }: any = await import("../../mods/bakers/core/actions.js");
const stale: any = await import("../../mods/bakers/core/stale.js");
const store: any = await import("../../mods/bakers/thread/store.js");

beforeEach(() => {
  reset();
  resetMod();
});

const sent = () => tools().filter(([t]) => t === "bakers_thread_delete");
const closed = () => env.calls.some((c) => c.fn === "closeOverlay");

/** The dialog Delete... opens for the resolved thread "Fix the build", drawn in its first frame. */
async function dialog(run: any = {}, reply: any = { branch: null }) {
  const runs = [{ id: "r1", n: 1, state: "cancelled", closed: true, kept: null, ...run }];
  const threads = [thread("a", "ended", { title: "Fix the build", runs }), thread("b")];
  await read(threads, { bakers_thread_delete: reply });
  await perform(["thread.delete", "a"]);
  const spec = env.calls.find((c) => c.fn === "openOverlay")?.args[0] as any;
  expect(spec.props).toEqual({ view: "dialog", form: "thread-delete", thread: "a" });
  env.calls.length = 0;
  const copy = mount(await load("bakers/main.js"), { ...spec.props, overlay: "overlay-1" });
  return { copy, threads };
}
const LOST = "Its conversation can no longer be resumed.";
const words = (text: string) => ['Delete "Fix the build"?', text, "Delete thread", "Keep it"];

test("it names the thread and what is lost; Keep it is the default and sends nothing", async () => {
  const { copy } = await dialog();
  expect(texts(copy.render())).toEqual(words(LOST));
  expect(find(copy.render(), "secondary").calls.font_weight).toEqual([600]); // the solid one
  await flush();
  expect([fetched(), tools()]).toEqual([[], []]); // nothing is asked before the button
  click(find(copy.render(), "secondary"));
  await flush();
  expect([closed(), sent()]).toEqual([true, []]);
});

test("a kept worktree is named with its place and its reason", async () => {
  const { copy } = await dialog({ folder: "/work/wt-1", kept: "It has uncommitted changes" });
  const where =
    "Its worktree stays on the runner's machine, in /work/wt-1: It has uncommitted changes";
  expect(texts(copy.render())).toEqual(words(`${LOST} ${where}`));
});

test("a server that does not tell of a worktree is no reason to say nothing", async () => {
  const { copy } = await dialog({ folder: "/work/wt-1", kept: undefined });
  const unknown = "Whether it left a worktree is not known here.";
  expect(texts(copy.render())).toEqual(words(`${LOST} ${unknown}`));
});

test("deleted, the row goes before any read, and a read under way does not bring it back", async () => {
  const { copy, threads } = await dialog();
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
  store.requestThreads();
  void stale.serveAsked(); // still holds the thread
  await flush(4);
  click(find(copy.render(), "primary"));
  await flush();
  expect(sent()).toEqual([["bakers_thread_delete", { thread: "a" }]]);
  expect(closed()).toBe(true);
  const uuids = () => store.threadsOf("p1").map((t: any) => t.uuid);
  expect(uuids()).toEqual(["b"]);
  answer();
  await flush();
  expect(uuids()).toEqual(["b"]);
  env.fetch = real;
  threads.shift();
  expect(stale.asked("threads", "p1")).toBe(true);
  await reread();
  expect(uuids()).toEqual(["b"]);
});

test("a refusal shows in the dialog in bakers' words, and the row stays", async () => {
  const { copy } = await dialog({}, new Error("Its last run is still open"));
  click(find(copy.render(), "primary"));
  await flush();
  expect(texts(copy.render())).toContain("Not deleted: Its last run is still open");
  expect(closed()).toBe(false);
  expect(store.threadOf("a")).not.toBeNull();
});
