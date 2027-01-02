// The writes of ticket/commands.js and what is read after them.
import { beforeEach, expect, test } from "bun:test";
import { activeSpace, backend, read, resetMod } from "../fixtures/shop";
import { cli, env, fetched, reset, tools } from "../harness";

const commands: any = await import("../../mods/bakers/ticket/commands.js");

const store: any = await import("../../mods/bakers/ticket/store.js");
const { CONFLICT, saveField }: any = await import("../../mods/bakers/ticket/fields.js");
const confirm: any = await import("../../mods/bakers/ticket/form/confirm.js");
const { ticketEditForm }: any = await import("../../mods/bakers/ticket/form/edit.js");
const { createForm }: any = await import("../../mods/bakers/ticket/form/create.js");
const { FormState } = await import("../../mods/bakers/form/state.js");
const { submit } = await import("../../mods/bakers/form/submit.js");
const { get } = await import("../../mods/bakers/core/registry.js");

beforeEach(() => {
  reset();
  resetMod();
});

test("publish posts a comment of the given type", async () => {
  cli({ bakers_comment_publish: { id: "c9" } });
  await commands.publish("SHOP-41", "acceptance", "AC1 holds.");
  expect(tools()).toEqual([
    ["bakers_comment_publish", { ticket: "SHOP-41", type: "acceptance", body: "AC1 holds." }],
  ]);
});

test("comment is a publish of type comment", async () => {
  cli({ bakers_comment_publish: { id: "c9" } });
  await commands.comment("SHOP-41", "Hello");
  expect(tools()).toEqual([
    ["bakers_comment_publish", { ticket: "SHOP-41", type: "comment", body: "Hello" }],
  ]);
});

// --- After a write: that one ticket is read, never the list -----------------------------------

const WRITES = {
  bakers_comment_publish: {},
  bakers_run_cancel: {},
  bakers_ticket_classify: {},
  bakers_ticket_create: { identifier: "SHOP-58" },
  bakers_ticket_restart: {},
  bakers_ticket_transition: {},
  bakers_ticket_update: {},
};

/** The shop with its tickets loaded and no call recorded yet. */
async function shop(replies: Record<string, unknown> = {}) {
  activeSpace();
  backend({ ...WRITES, ...replies });
  await store.ready();
  await store.getStore().catalogRead;
  env.calls.length = 0;
}

/** The ticket reads and list reads sent, in order: "u41", "SHOP-41" or "list". */
const ticketReads = () =>
  fetched().flatMap((u) => {
    const byUuid = u.match(/\/bb_ticket\/bb_ticket\/([^?]+)\?/);
    if (byUuid) return [byUuid[1]];
    if (u.includes("blocked_by.id")) return []; // comes with its ticket's read
    if (!u.includes("/bb_ticket/bb_ticket?")) return u.includes("/bb_run/ticket?") ? ["runs"] : [];
    return [u.match(/\[value\](?:\[\])?=([A-Z]+-\d+)/)?.[1] ?? "list"];
  });

/** SHOP-41 with other server values for the length of fn. */
async function withRead(extra: Record<string, unknown>, fn: () => Promise<void>) {
  const before = { ...read.u41 };
  Object.assign(read.u41, extra);
  try {
    await fn();
  } finally {
    read.u41 = before;
  }
}

const priority = () => store.getStore().cached("SHOP-41")?.ticket.priority;
const note = () => env.shared["bakers.fieldNote"];

test("saving a field reads its ticket once before the write and once after, never the list", async () => {
  await shop({
    bakers_ticket_update: (a: any) => {
      read.u41.priority = a.priority;
      return {};
    },
  });
  await withRead({}, async () => {
    expect(await saveField("SHOP-41", "priority", 2, { value: 1 })).toBe("saved");
    expect(ticketReads()).toHaveLength(1);
    // compared, not stored: one save changes the store once
    expect(store.getStore().rev("SHOP-41")).toBe(0);
    await store.serveRequested();
    expect(ticketReads()).toHaveLength(2);
    expect(ticketReads()[1]).toBe("u41");
    expect(ticketReads()).not.toContain("list");
    expect(ticketReads()).not.toContain("runs");
    expect(priority()).toBe(1);
  });
});

test("a field changed meanwhile is not written; the store then holds the server's value", async () => {
  await shop();
  await withRead({ priority: 3 }, async () => {
    expect(await saveField("SHOP-41", "priority", 2, { value: 1 })).toBe("conflict");
    expect(tools()).toEqual([]);
    expect(note()).toMatchObject({ field: "priority", text: CONFLICT, error: true });
    await store.serveRequested();
    expect(priority()).toBe(3);
  });
});

test("a refused write tells the server's words at the field", async () => {
  await shop({ bakers_ticket_update: new Error("Priority is locked.") });
  expect(await saveField("SHOP-41", "priority", 2, { value: 1 })).toBe("error");
  expect(note()).toMatchObject({ field: "priority", text: "Priority is locked.", error: true });
});

test("labels the server sends without names are no conflict", async () => {
  await shop({ jsonapi: { omit: ["bb_term--label"] } });
  const base = ["Question", "checkout"];
  expect(await saveField("SHOP-41", "labels", base, { remove: ["checkout"] })).toBe("saved");
});

test("a save answered while an older refresh is still open keeps the new value", async () => {
  await shop({
    bakers_ticket_update: (a: any) => {
      read.u41.priority = a.priority;
      return {};
    },
  });
  const serve = env.fetch;
  // The list of the refresh is answered before the save and arrives only after it.
  let captured = () => {};
  const taken = new Promise<void>((ok) => (captured = ok));
  let release = () => {};
  const gate = new Promise<void>((ok) => (release = ok));
  env.fetch = async (url: string, opts?: any) => {
    const answer = await serve(url, opts);
    if (/bb_ticket\/bb_ticket\?/.test(url) && url.includes("closed")) {
      captured();
      await gate;
    }
    return answer;
  };
  const listed = () => store.getStore().tickets.find((t: any) => t.id === "u41").priority;
  await withRead({}, async () => {
    const refresh = store.getStore().refresh();
    await taken;
    expect(await saveField("SHOP-41", "priority", 2, { value: 1 })).toBe("saved");
    await store.serveRequested();
    expect(listed()).toBe(1);
    release();
    await refresh;
    expect(listed()).toBe(1);
    expect(priority()).toBe(1);
  });
});

const SHOP = { ticket: "SHOP-41" };
/** Each form with what is typed into it. */
const FORMS: [string, () => any, Record<string, unknown>][] = [
  ["state", () => confirm.stateForm({ ...SHOP, from: "working", to: "review" }), { comment: "Go" }],
  ["freeze", () => confirm.freezeForm(SHOP), {}],
  ["unfreeze", () => confirm.unfreezeForm(SHOP), {}],
  ["move", () => confirm.moveForm({ ...SHOP, runner: "c2", name: "ci" }), { reason: "" }],
  ["cancel", () => confirm.cancelForm(SHOP), { reason: "" }],
  ["restart", () => confirm.restartForm(SHOP), { reason: "" }],
  ["edit", () => ticketEditForm(SHOP), { estimate: "2h", type: "chore" }],
];

for (const [name, build, values] of FORMS) {
  test(`the form ${name} has its own ticket read after it is sent, and nothing else`, async () => {
    await shop();
    const def = await build();
    const state = new FormState(def);
    Object.assign(state.values, values);
    const r = await submit(def, state);
    expect(r.ok).toBe(true);
    await def.after(r.results);
    env.calls.length = 0;
    await store.serveRequested();
    expect(ticketReads()).toEqual(["u41"]);
  });
}

test("a first step that went through is read although the second failed", async () => {
  for (const [build, refused] of [
    [
      () => confirm.stateForm({ ...SHOP, from: "working", to: "review" }),
      "bakers_ticket_transition",
    ],
    [() => confirm.moveForm({ ...SHOP, runner: "c2", name: "ci" }), "bakers_ticket_update"],
    [() => ticketEditForm(SHOP), "bakers_ticket_classify"],
  ] as const) {
    resetMod();
    await shop({ [refused]: new Error("Not allowed") });
    const def = await build();
    const state = new FormState(def);
    Object.assign(state.values, { comment: "Go", reason: "", estimate: "2h", type: "chore" });
    expect((await submit(def, state)).ok).toBe(false);
    env.calls.length = 0;
    await store.serveRequested();
    expect(ticketReads()).toEqual(["u41"]);
  }
});

test("the actions classify and labels have their ticket read, and nothing else", async () => {
  await shop();
  for (const [action, fields] of [
    ["ticket.classify", { type: "chore" }],
    ["ticket.labels", { labels_add: ["auto"] }],
  ] as const) {
    env.calls.length = 0;
    await get("action", action)?.run("SHOP-41", fields);
    await store.serveRequested();
    expect(ticketReads()).toEqual(["u41"]);
  }
});

test("a created ticket is asked for before it is selected, and is the only one read", async () => {
  env.shared["bakers.projects"] = ["p1"];
  await shop();
  const def = createForm();
  // Selecting it wakes the panel; by then the request has to stand.
  const asked: boolean[] = [];
  const shared = env.shared;
  env.shared = new Proxy(shared, {
    set(target, key, value) {
      if (key === "bakers.selected") asked.push(store.refreshRequested());
      return Reflect.set(target, key, value);
    },
  });
  await def.after([{ identifier: "SHOP-58" }]);
  env.shared = shared;
  expect(asked).toEqual([true]);
  expect(env.shared["bakers.selected"]).toBe("SHOP-58");
  await store.serveRequested();
  expect(ticketReads()).toEqual(["u58"]);
});

/** Sends the form Edit..., opened before somebody set the estimate to 999 minutes, or `extra`. */
async function editedLate(values: any, extra: any = { time_estimate: 999 * 60 }) {
  await shop();
  const def = await ticketEditForm(SHOP);
  let r: any;
  await withRead(extra, async () => {
    const state = new FormState(def);
    Object.assign(state.values, values);
    r = await submit(def, state);
  });
  return r;
}

test("Edit... refuses a field somebody changed since it opened", async () => {
  expect((await editedLate({ estimate: "2h" })).ok).toBe(false);
  expect(tools()).toEqual([]);
});

test("Edit... writes nothing at all when one of the fields to save was changed meanwhile", async () => {
  // the type is fine, the estimate is not; and the other way round
  expect((await editedLate({ estimate: "2h", type: "chore" })).ok).toBe(false);
  expect(tools()).toEqual([]);
  expect((await editedLate({ estimate: "2h", type: "chore" }, { type: "ship" })).ok).toBe(false);
  expect(tools()).toEqual([]);
});

test("Edit... saves one field although another one was changed meanwhile", async () => {
  expect((await editedLate({ type: "chore" })).ok).toBe(true);
  expect(tools()).toEqual([["bakers_ticket_classify", { ticket: "SHOP-41", type: "chore" }]]);
});

/** Edit... whose estimate was saved and whose type was refused, sent again with `again`. */
async function editedAgain(again: any) {
  await shop({ bakers_ticket_classify: new Error("Not allowed") });
  const def = await ticketEditForm(SHOP);
  const state = new FormState(def);
  Object.assign(state.values, { estimate: "2h", type: "chore" });
  expect((await submit(def, state)).ok).toBe(false);
  await shop();
  env.calls.length = 0;
  let r: any;
  await withRead({ time_estimate: 7200 }, async () => {
    Object.assign(state.values, again);
    r = await submit(def, state);
  });
  return r;
}
const TYPE: any = ["bakers_ticket_classify", { ticket: "SHOP-41", type: "chore" }];

test("Edit... sends an estimate changed again after the type was refused", async () => {
  expect((await editedAgain({ estimate: "3h" })).ok).toBe(true);
  expect(tools()).toEqual([
    ["bakers_ticket_update", { ticket: "SHOP-41", time_estimate: 10800 }],
    TYPE,
  ]);
});

test("Edit... sends the first estimate again when the saved one is taken back", async () => {
  expect((await editedAgain({ estimate: "8h" })).ok).toBe(true);
  expect(tools()).toEqual([
    ["bakers_ticket_update", { ticket: "SHOP-41", time_estimate: 28800 }],
    TYPE,
  ]);
});

test("Edit... sends a saved estimate once, also when the refused type is taken back", async () => {
  expect((await editedAgain({})).ok).toBe(true);
  expect(tools()).toEqual([TYPE]);
  resetMod();
  expect((await editedAgain({ type: "bug" })).ok).toBe(true);
  expect(tools()).toEqual([]);
});

test("Edit... sent again after its answer was lost takes its own value for no conflict", async () => {
  expect((await editedLate({ estimate: "2h" }, { time_estimate: 7200 })).ok).toBe(true);
});
