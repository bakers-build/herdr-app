// The key commands the ticket module answers: actions (cmd-K) and goto with a text. Each runs
// through shell.status's command loop, as a key press in Herdr does.
import { beforeEach, expect, test } from "bun:test";
import { activeSpace, backend, resetMod } from "../fixtures/shop";
import { env, flush, load, mount, reset } from "../harness";

const { findNode }: any = await import("../../mods/bakers/core/herdr.js");

beforeEach(() => {
  reset();
  resetMod();
});

/** Runs one key command with these tabs and this focus; returns the overlays it opened. */
async function command(c: string, focused: any, shared: Record<string, unknown> = {}) {
  activeSpace();
  backend();
  env.spaces[0].tabs.push(
    { id: "t5", name: "SHOP-41 working", index: 2, active: false },
    { id: "t6", name: "3", index: 3, active: false },
  );
  env.focused = { space: "s1", pane: "p1", ...focused };
  Object.assign(env.shared, shared);
  env.commands.push(c);
  const Bakers = await load("bakers/main.js");
  mount(Bakers, { view: "shell.status" });
  await flush();
  return env.calls.filter((x) => x.fn === "openOverlay").map((x) => x.args[0] as any);
}

/** The ticket's detail in front. */
const inFront = () => {
  findNode(env.layout, "center").active = "detail-ticket";
};

test("actions with a ticket in front opens the palette for it, centred by Herdr as one window", async () => {
  inFront();
  expect(await command("actions", { tab: "t6" }, { "bakers.selected": "SHOP-41" })).toEqual([
    {
      mod: "bakers",
      props: { view: "ticket.actions", ticket: "SHOP-41" },
      kind: "window",
      key: "bakers.actions",
      width: 480,
      height: 622,
    },
  ]);
});

test("actions with the run focused targets the ticket in front", async () => {
  inFront();
  const [o] = await command(
    "actions",
    { tab: "t6", pane: null, terminal: "t7" },
    { "bakers.selected": "SHOP-41" },
  );
  expect(o.props.ticket).toBe("SHOP-41");
});

test("actions with Herdr's tabs in front targets no ticket", async () => {
  const [o] = await command("actions", { tab: "t6" }, { "bakers.selected": "SHOP-56" });
  expect(o.props.ticket).toBeNull();
});

test("goto opens the palette on its tickets page, with a text when given", async () => {
  inFront();
  const [o] = await command("goto:deliv", { tab: "t6" }, { "bakers.selected": "SHOP-41" });
  expect(o).toEqual({
    mod: "bakers",
    props: { view: "ticket.actions", ticket: "SHOP-41", page: "tickets", query: "deliv" },
    kind: "window",
    key: "bakers.actions",
    width: 480,
    height: 622,
  });
  reset();
  resetMod();
  const [plain] = await command("goto", { tab: "t0" });
  expect(plain.props).toEqual({ view: "ticket.actions", ticket: null, page: "tickets" });
});

const run = () => env.calls.filter((c) => c.fn === "run").map((c) => c.args[0]);

test("tickets shows the sidebar and gives the tree the keyboard", async () => {
  findNode(env.layout, "sidebar").hidden = true;
  await command("tickets", { tab: "t6" });
  expect(run()).toContain("layout.show");
  expect(env.shared["bakers.keyboard"]).toMatchObject({ by: "tree" });
});

test("filter shows the tree and opens its filter", async () => {
  findNode(env.layout, "sidebar").hidden = true;
  expect(await command("filter", { tab: "t6" })).toMatchObject([
    { kind: "popup", props: { view: "ticket.filter" } },
  ]);
  expect(run()).toContain("layout.show");
});

test("the filter opens where its button stands, from every copy", async () => {
  expect(
    await command("filter", { tab: "t6" }, { "bakers.filterAt": { x: 90, y: 104, zoom: 1 } }),
  ).toMatchObject([{ kind: "popup", at: { x: 90, y: 104 } }]);
  env.zoom = 1.5; // the button moved, and no pointer told where
  env.calls.length = 0;
  const [o] = await command("filter", { tab: "t6" });
  expect(o.at).toBeUndefined();
});

test("my-runs switches the filter My runs on and off, leaves the others and goes to the tree", async () => {
  await command("my-runs", { tab: "t6" }, { "bakers.filter": { state: "plan" } });
  expect(env.shared["bakers.filter"]).toMatchObject({ myRuns: true, states: ["plan"] });
  expect(env.shared["bakers.keyboard"]).toMatchObject({ by: "tree" });
  await command("my-runs", { tab: "t6" });
  expect(env.shared["bakers.filter"]).toMatchObject({ myRuns: false, states: ["plan"] });
});

test("panel brings the detail to the front, and when it is there hides and shows its side", async () => {
  await command("panel", { tab: "t6" }, { "bakers.selected": "SHOP-41" });
  expect(env.shared["bakers.front"]).toMatchObject({ front: "ticket" });
  expect(env.shared["bakers.sideHidden"]).toBeFalsy();
  reset();
  resetMod();
  inFront();
  findNode(env.layout, "panel").hidden = false;
  await command("panel", { tab: "t6" }, { "bakers.selected": "SHOP-41" });
  expect(env.shared["bakers.sideHidden"]).toBe(true);
});

test("refresh, listed in cmd-K, asks for everything once more, and for nothing while it is read", async () => {
  const { getStore }: any = await import("../../mods/bakers/ticket/store.js");
  const { get }: any = await import("../../mods/bakers/core/registry.js");
  expect(get("command", "refresh").label).toBe("Refresh");
  const before = getStore().epoch();
  await command("refresh", { tab: "t6" });
  expect(getStore().epoch()).toBeGreaterThan(before);
});

test("a second refresh while one is open reads nothing more, nor one during the first load", async () => {
  const { getStore, ready }: any = await import("../../mods/bakers/ticket/store.js");
  const { refreshAll }: any = await import("../../mods/bakers/ticket/view/commands.js");
  const stale: any = await import("../../mods/bakers/core/stale.js");
  activeSpace();
  backend();
  const first = ready();
  const loading = getStore().epoch();
  refreshAll();
  await stale.serve();
  await first;
  await flush();
  expect(getStore().epoch()).toBe(loading);
  let begun = 0;
  const { refresh } = getStore();
  getStore().refresh = () => {
    begun++;
    return refresh();
  };
  refreshAll();
  refreshAll();
  const read = stale.serve();
  refreshAll();
  await Promise.all([read, stale.serve()]);
  await flush();
  expect(begun).toBe(1);
  refreshAll(); // that one is over
  await stale.serve();
  expect(begun).toBe(2);
});
