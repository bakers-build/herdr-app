// The open ticket as the header shows it (front.object.head) and its Actions menu (front.object.actions).
import { beforeEach, expect, test } from "bun:test";
import { backend, live, resetMod } from "../fixtures/shop";
import { env, flush, load, reset } from "../harness";

const store: any = await import("../../mods/bakers/ticket/store.js");
const projects: any = await import("../../mods/bakers/project/state.js");
const shop: any = await import("../fixtures/shop");
const { ticketMenu, head, actions }: any = await import(
  "../../mods/bakers/ticket/presenter/head.js"
);

beforeEach(async () => {
  await load("bakers/main.js");
  reset();
  resetMod();
});

const detail = (o: any = {}, runs: any[] = [{ state: "running", closed: false }]) => ({
  ticket: { identifier: "SHOP-41", state: "working", frozen: false, ...o },
  runs,
});
const by = (items: any[], label: string) => items.find((i) => i.label === label);

async function loaded(id: string | null = null, extra: any = {}) {
  backend(extra);
  await Promise.all([store.ready(), projects.loadChoices()]);
  if (id) await store.getStore().ensure(id);
  await flush();
}

test("the menu: three groups in the board's order, its keys, and only the last one in red", () => {
  const items = ticketMenu(detail(), null);
  expect(items.map((i: any) => i.label)).toEqual([
    "Edit...",
    "Change state...",
    "Move to...",
    "Copy identifier",
    "Show agent",
    "Restart runs...",
    "Cancel run...",
    "Freeze...",
    "Cancel ticket...",
  ]);
  expect(items.flatMap((i: any, n: number) => (i.separator ? [n] : []))).toEqual([4, 7]);
  expect(items.flatMap((i: any) => i.keys ?? [])).toEqual(["E", "R", "Y", "G", "F", "X"]);
  expect(items.flatMap((i: any) => (i.danger ? [i.label] : []))).toEqual(["Cancel ticket..."]);
  expect(items.every((i: any) => !i.reason)).toBe(true);
  expect(by(items, "Change state...").action).toEqual(["ticket.state", "SHOP-41"]);
  expect(by(items, "Move to...").action).toEqual(["ticket.move", "SHOP-41"]);
  expect(by(items, "Copy identifier").action).toEqual(["copy", "SHOP-41"]);
});

test("what cannot run says why", () => {
  const idle = ticketMenu(detail({}, []), "No live run terminal");
  expect(by(idle, "Cancel run...").reason).toBe("No active run");
  expect(by(idle, "Show agent").reason).toBe("No live run terminal");
  const closed = ticketMenu(detail({ state: "done" }), null);
  for (const label of ["Cancel ticket...", "Restart runs..."])
    expect(by(closed, label).reason).toBe("A closed ticket cannot be changed any more.");
  const frozen = ticketMenu(detail({ frozen: true }), null);
  expect(by(frozen, "Unfreeze...").action).toEqual([
    "form.open",
    "unfreeze",
    { ticket: "SHOP-41" },
  ]);
});

test("the header of a ticket read in full", async () => {
  const links = shop.read.u41.links;
  shop.read.u41.links = [
    { uri: "https://shop.example/link/entry", title: "Preview" },
    { uri: "https://git.example/acme/shop/-/merge_requests/91", title: "MR !91" },
  ];
  try {
    await loaded("SHOP-41");
  } finally {
    shop.read.u41.links = links;
  }
  env.terminals = [live("t7", "SHOP-41", { status: "blocked" })];
  const h = head("SHOP-41");
  expect(h).toMatchObject({
    parent: { label: "acme-shop", action: ["project.open", "p1"] },
    name: "SHOP-41",
    state: "working",
    stateAction: ["ticket.state", "SHOP-41"],
    facts: [
      { label: "Type", value: "bug" },
      { label: "Recipe", value: "matt" },
      { label: "Labels", value: "Question, checkout", cut: true },
    ],
    // merge requests first
    links: [
      { label: "MR !91", url: "https://git.example/acme/shop/-/merge_requests/91" },
      { label: "Preview", url: "https://shop.example/link/entry" },
    ],
  });
  expect(h.title).toBe(store.getStore().cached("SHOP-41").ticket.title);
  expect(h.dot).toEqual({ state: "blocked", title: "Blocked · Waits for you" });
});

test("the dot: what its run does, none without one", async () => {
  await loaded("SHOP-41");
  env.terminals = [live("t7", "SHOP-41", { status: "working" })];
  expect(head("SHOP-41").dot).toEqual({ state: "working", title: "Working" });
  expect(head("SHOP-59").dot).toBeNull();
});

test("what a ticket does not have is left out", async () => {
  await loaded("SHOP-59");
  expect(head("SHOP-59")).toMatchObject({ name: "SHOP-59", facts: [], links: [] });
});

test("a ticket not read yet: what the list knows, and no actions", async () => {
  await loaded();
  expect(head("SHOP-59")).toEqual({
    parent: { label: "acme-shop", action: ["project.open", "p1"] },
    name: "SHOP-59",
    dot: null,
    title: "W two",
    state: "working",
    stateAction: null,
    facts: [],
    links: [],
  });
  expect(actions("SHOP-59")).toEqual([]);
  await store.getStore().ensure("SHOP-59");
  expect(actions("SHOP-59").length).toBe(9);
});

test("a ticket the list does not know has its identifier alone", async () => {
  await loaded();
  expect(head("SHOP-999")).toMatchObject({ name: "SHOP-999", title: "", state: null, facts: [] });
});
