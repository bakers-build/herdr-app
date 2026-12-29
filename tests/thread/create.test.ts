// The form New thread: what it offers, what it sends and what it says when bakers refuses.
import { beforeEach, expect, test } from "bun:test";
import { resetMod } from "../fixtures/shop";
import { broken, CORE, intercept, opened, read } from "../fixtures/threads";
import { click, env, fetched, find, flush, load, mount, reset, texts, tools } from "../harness";

const { createForm }: any = await import("../../mods/bakers/thread/form/create.js");
const { FormState }: any = await import("../../mods/bakers/form/state.js");
const { submit }: any = await import("../../mods/bakers/form/submit.js");
const store: any = await import("../../mods/bakers/thread/store.js");
const { get }: any = await import("../../mods/bakers/core/registry.js");

beforeEach(() => {
  reset();
  resetMod();
});

const [c1, c2] = CORE;
const LABELS = { catalog: { labels: ["agent:claude", "agent:codex", "runtime:docker", "idea"] } };
const made = { uuid: "t1", state: "new" };
const written = () => tools().filter(([t]) => /thread_(create|start)$/.test(t));

/** The form of p1 and how to send it. */
async function form(tools: any = {}, jsonapi: any = LABELS) {
  await read([], { ...tools, jsonapi });
  const def = createForm({ project: "p1" });
  const state = new FormState(def);
  return { def, state, send: () => submit(def, state) };
}
const field = (def: any, name: string) => def.fields.find((f: any) => f.name === name);

test("the fields, their order and what is chosen without a choice", async () => {
  const { def, state } = await form();
  expect(def.title).toBe("New thread");
  expect(def.fields.map((f: any) => f.name)).toEqual(["title", "runner", "labels", "worktree"]);
  expect(field(def, "runner").options).toEqual([
    "cw-macbook · acme-shop",
    "cw-framework · acme-shop (offline)",
  ]);
  expect(field(def, "labels").options).toEqual(["agent:claude", "agent:codex", "runtime:docker"]);
  expect(state.values).toEqual({
    title: "",
    runner: "cw-macbook · acme-shop",
    labels: [],
    worktree: false,
  });
});

test("the two notes about the worktree", async () => {
  const { note } = field((await form()).def, "worktree");
  expect(note).toContain("Without its own worktree a thread on the host only reads.");
  expect(note).toContain(
    "An own worktree and an isolating runtime exclude each other: bakers ends such a thread.",
  );
});

test("a second label of a kind replaces the first", async () => {
  const { one } = field((await form()).def, "labels");
  expect(one("agent:claude")).toBe(one("agent:codex"));
  expect(one("agent:claude")).not.toBe(one("runtime:docker"));
});

test("two runners with one label are told apart, and the chosen one is sent", async () => {
  const twin = { ...c2, id: "0a1b2c3d-twin" };
  const { def, state, send } = await form(
    { bakers_thread_create: made, bakers_thread_start: {} },
    { runners: [c2, twin] },
  );
  const [first, second] = field(def, "runner").options;
  expect([first, second].sort()).toEqual([
    "cw-macbook · acme-shop",
    expect.stringMatching(/^cw-macbook · acme-shop · \w+/),
  ] as any);
  state.set("title", "Hi");
  state.set("runner", second);
  await send();
  const runner = written()[0][1].conductor;
  expect(["c2", "0a1b2c3d-twin"]).toContain(runner);
  expect(written()).toHaveLength(2);
});

test("a title is needed, of at most 255 characters", async () => {
  const { def } = await form();
  const errors = (title: string) => def.validate({ title, runner: "cw-macbook · acme-shop" });
  expect(errors("   ")).toEqual({ title: "A thread needs a title." });
  expect(errors("x".repeat(256))).toEqual({
    title: "The title has 256 characters; at most 255 are allowed.",
  });
  expect(errors("😀".repeat(255))).toBeNull();
  expect(errors(`  ${"x".repeat(255)}  `)).toBeNull();
});

test("sends create, then start, then asks for a read", async () => {
  const { state, def, send } = await form({
    bakers_thread_create: made,
    bakers_thread_start: {},
  });
  state.set("title", "  Fix the build ");
  state.set("labels", ["agent:claude"]);
  state.set("worktree", true);
  const r = await send();
  expect(r.ok).toBe(true);
  expect(written()).toEqual([
    [
      "bakers_thread_create",
      { conductor: "c2", title: "Fix the build", labels: ["agent:claude"], worktree: true },
    ],
    ["bakers_thread_start", { thread: "t1" }],
  ]);
  def.after?.(r.results);
  const before = fetched().length;
  await store.serve();
  expect(fetched().length).toBeGreaterThan(before);
});

test("nothing chosen, nothing sent but the runner and the title", async () => {
  const { state, send } = await form({ bakers_thread_create: made, bakers_thread_start: {} });
  state.set("title", "Hi");
  await send();
  expect(written()[0][1]).toEqual({ conductor: "c2", title: "Hi" });
});

test("a refused create keeps the input and shows bakers' words", async () => {
  const { state, send } = await form({ bakers_thread_create: new Error("Not your runner") });
  state.set("title", "Hi");
  expect((await send()).ok).toBe(false);
  expect(state.message.message).toBe("Not created: Not your runner");
  expect(state.values.title).toBe("Hi");
  expect(written()).toHaveLength(1);
});

test("a refused start says so, and sending again only starts, also after the title was edited", async () => {
  let refuse = true;
  const { state, send } = await form({
    bakers_thread_create: made,
    bakers_thread_start: () => (refuse ? new Error("The runner is gone") : {}),
  });
  state.set("title", "Hi");
  expect((await send()).ok).toBe(false);
  expect(state.message.message).toBe("Thread created; not started: The runner is gone");
  // the thread exists now, so the list is asked for it even when the form is only closed
  const before = fetched().length;
  await store.serve();
  expect(fetched().length).toBeGreaterThan(before);
  refuse = false;
  state.set("title", "Hello");
  expect((await send()).ok).toBe(true);
  expect(written().map(([t]) => t)).toEqual([
    "bakers_thread_create",
    "bakers_thread_start",
    "bakers_thread_start",
  ]);
});

test("labels that could not be read: the form says so and offers none", async () => {
  await opened([], { jsonapi: LABELS });
  intercept("/bb_term/label", broken);
  await store.serve();
  const def = createForm({ project: "p1" });
  expect(field(def, "labels")).toBeUndefined();
  expect(def.text).toBe(
    "Labels could not be loaded: HTTP 500: bb_term/label. A thread without labels can still be created.",
  );
});

test("labels still being read: the form says so", async () => {
  await opened([], { jsonapi: LABELS });
  const def = createForm({ project: "p1" });
  expect(field(def, "labels")).toBeUndefined();
  expect(def.text).toBe(
    "The labels are still loading. A thread without labels can be created; open this again to choose some.",
  );
});

test("a workspace without such labels: neither field nor text", async () => {
  const { def } = await form({}, { catalog: { labels: ["idea"] } });
  expect(field(def, "labels")).toBeUndefined();
  expect(def.text).toBeNull();
});

test("the runners went offline or away since: the runner has to be one that is offered", async () => {
  const { def } = await form({}, { runners: [c1] });
  expect(field(def, "runner").value).toBe("cw-framework · acme-shop (offline)");
  expect(def.validate({ title: "Hi", runner: "" })).toEqual({ runner: "Choose a runner." });
});

test("New thread opens the form on the project, drawn in its first frame", async () => {
  await read([], { jsonapi: LABELS });
  await get("action", "thread.new").run("p1");
  const spec: any = env.calls.find((c) => c.fn === "openOverlay")?.args[0];
  expect(spec.props).toEqual({ view: "dialog", form: "thread-create", project: "p1" });
  const dialog = mount(await load("bakers/main.js"), spec.props);
  const drawn = texts(dialog.render());
  for (const text of ["New thread", "RUNNER", "LABELS", "agent:claude", "Own worktree"])
    expect(drawn).toContain(text);
  click(find(dialog.render(), "labels-agent:claude"));
  await flush(1);
  expect(dialog.inner.state.values.labels).toEqual(["agent:claude"]);
});
