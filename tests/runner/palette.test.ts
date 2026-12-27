// cmd-K: Manage bakers, and "Start runner <project> · <machine>" for your own offline runners.
import { beforeEach, expect, test } from "bun:test";
import { RUNNERS, world } from "../fixtures/runners";
import { activeSpace, resetMod } from "../fixtures/shop";
import { env, find, flush, key, load, mount, reset, texts, walk } from "../harness";

const store: any = await import("../../mods/bakers/runner/store.js");

beforeEach(() => {
  reset();
  resetMod();
});

async function palette(runners: any[] = RUNNERS) {
  activeSpace();
  const w = world({ jsonapi: { runners } });
  await store.load();
  const copy = mount(await load("bakers/main.js"), {
    view: "ticket.actions",
    ticket: null,
    overlay: "o",
  });
  await flush();
  return { w, copy };
}
const starts = (root: any) => {
  const out: string[] = [];
  walk(root, (n) => {
    if (String(n.calls.id?.[0]).startsWith("start-"))
      out.push(texts(n).filter(Boolean).join(" | "));
  });
  return out;
};

test("Manage bakers is always listed; Start runner only with text, and only yours that are offline", async () => {
  const { copy } = await palette();
  expect(texts(find(copy.render(), "cmd-manage"))).toContain("Manage bakers");
  expect(starts(copy.render())).toEqual([]);
  copy.inner.input.type("start runner");
  expect(starts(copy.render())).toEqual(["Start runner acme-shop · cw-framework"]);
});

test("Enter enqueues the start with a toast, closes the palette and opens nothing", async () => {
  const { w, copy } = await palette();
  copy.inner.input.type("start runner");
  copy.render();
  key(copy.render(), "enter");
  expect(store.getRunners().job("c1")).toMatchObject({ kind: "start", state: "running" });
  expect(env.calls.some((c) => c.fn === "closeOverlay")).toBe(true);
  expect(env.calls.some((c) => c.fn === "openOverlay")).toBe(false);
  w.runner = async () => ({ code: 1, stdout: "", stderr: "no checkout" });
  await store.serveJobs();
  expect(env.calls.filter((c) => c.fn === "notify").length).toBe(1);
});

test("one that cannot start shows its reason and is skipped", async () => {
  const { copy } = await palette();
  env.machines = [];
  copy.inner.input.type("start runner");
  expect(starts(copy.render())).toEqual([
    "Start runner acme-shop · cw-framework | cw-framework: Not set up in Herdr",
  ]);
  key(copy.render(), "enter");
  expect(store.getRunners().job("c1")).toBeNull();
});

test("two of one project and machine carry their label", async () => {
  const { copy } = await palette([RUNNERS[0], { ...RUNNERS[0], id: "c9", label: "second" }]);
  copy.inner.input.type("start runner");
  expect(starts(copy.render())).toEqual([
    "Start runner acme-shop · cw-framework (cw-framework · acme-shop)",
    "Start runner acme-shop · cw-framework (second)",
  ]);
});
