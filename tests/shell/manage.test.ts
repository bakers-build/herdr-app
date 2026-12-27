// The overlay Manage bakers: the lists registered as manage.section on the left, the chosen object
// on the right, edited in place.
import { beforeEach, expect, test } from "bun:test";
import { world } from "../fixtures/runners";
import { resetMod } from "../fixtures/shop";
import {
  click,
  env,
  fetched,
  find,
  fireTimers,
  flush,
  key,
  load,
  mount,
  reset,
  texts,
  walk,
} from "../harness";

const store: any = await import("../../mods/bakers/runner/store.js");
const projects: any = await import("../../mods/bakers/project/state.js");
const { perform }: any = await import("../../mods/bakers/core/actions.js");

beforeEach(() => {
  reset();
  resetMod();
});

async function manage(props: any = {}, extra: any = {}) {
  const w = world(extra);
  await store.load();
  await projects.loadChoices();
  const copy = mount(await load("bakers/main.js"), {
    view: "shell.manage",
    overlay: "o1",
    ...props,
  });
  await flush();
  return { w, copy, root: () => copy.render() };
}
const rows = (root: any) => {
  const out: string[] = [];
  walk(root, (n) => {
    const id = n.calls.id?.[0];
    if (typeof id === "string" && id.startsWith("manage-row-")) out.push(id.slice(11));
  });
  return out;
};
const chosen = (root: any) => {
  let hit = null as string | null;
  walk(root, (n) => {
    if (n.calls.selected?.[0] === true && String(n.calls.id?.[0]).startsWith("manage-row-"))
      hit = n.calls.id[0].slice(11);
  });
  return hit as string | null;
};
const closed = () => env.calls.filter((c) => c.fn === "closeOverlay").map((c) => c.args[0]);

test("lists on the left, the object on the right; typing filters; Up and Down select", async () => {
  const { copy, root } = await manage();
  expect(texts(find(root(), "manage-lists"))).toEqual(["Runners", "Machines", "Projects"]);
  expect(rows(root())).toEqual(["c1", "c2", "c3"]);
  expect(chosen(root())).toBe("c1");
  expect(texts(find(root(), "manage-detail"))).toContain("cw-framework · acme-shop");
  key(root(), "down");
  expect(chosen(root())).toBe("c2");
  expect(texts(find(root(), "manage-detail"))).toContain("cw-macbook · acme-shop");
  key(root(), "up");
  key(root(), "up");
  expect(chosen(root())).toBe("c1");
  copy.inner.input.type("vps");
  expect(rows(root())).toEqual(["c3"]);
  expect(chosen(root())).toBe("c3");
  copy.inner.input.type("zzz");
  expect(rows(root())).toEqual([]);
  expect(texts(root())).toContain("Nothing matches.");
  click(find(root(), "manage-list-machines"));
  expect(rows(root())).toEqual(["m1", "m2", "m3"]);
  click(find(root(), "manage-row-m3"));
  expect(texts(find(root(), "manage-detail"))).toContain("vps");
  click(find(root(), "manage-list-projects"));
  expect(texts(find(root(), "manage-detail"))).toContain("acme-shop");
});

test("Esc cancels an edit, then a pending stop, then closes; the selected ticket stays; a press outside does not close", async () => {
  const model: any = await import("../../mods/bakers/machine/model.js");
  model.WRITABLE.push("name");
  try {
    env.shared["bakers.selected"] = "SHOP-41";
    const m = await manage({ list: "machines", id: "m1" });
    click(find(m.root(), "field-value-name"));
    expect(find(m.root(), "field-input-name")).toBeDefined();
    key(m.root(), "escape");
    expect(find(m.root(), "field-input-name")).toBeUndefined();
    expect(closed()).toEqual([]);
    expect(m.copy.inner.input.focused).toBe(true);
    click(find(m.root(), "manage-list-runners"));
    click(find(m.root(), "manage-row-c2"));
    click(find(m.root(), "runner-stop"));
    await flush();
    expect(find(m.root(), "runner-stop-ask")).toBeDefined();
    key(m.root(), "escape");
    expect(find(m.root(), "runner-stop-ask")).toBeUndefined();
    expect(closed()).toEqual([]);
    expect(m.root().calls.on_mouse_down_out).toBeUndefined();
    key(m.root(), "escape");
    expect(closed()).toEqual(["o1"]);
    expect(env.shared["bakers.selected"]).toBe("SHOP-41");
  } finally {
    model.WRITABLE.length = 0;
  }
});

test("it opens on Runners first, then on the last list; list and id in the props win", async () => {
  const first = await manage();
  expect(rows(first.root())[0]).toBe("c1");
  click(find(first.root(), "manage-list-projects"));
  expect(env.shared["bakers.manageList"]).toBe("projects");
  expect(rows((await manage()).root())).toEqual(["p1"]);
  const machine = (await manage({ list: "machines", id: "m2" })).root();
  expect(chosen(machine)).toBe("m2");
  // an id alone finds its list
  const byId = (await manage({ id: "c3" })).root();
  expect(chosen(byId)).toBe("c3");
});

test("it takes the keyboard on its first layout and late, and asks for a fresh load without starting one", async () => {
  const { copy, root } = await manage();
  copy.inner.input.focused = false;
  root().calls.on_size_change[0]({ width: 900, height: 600 }, {});
  expect(copy.inner.input.focused).toBe(true);
  copy.inner.input.focused = false;
  fireTimers(600);
  expect(copy.inner.input.focused).toBe(true);
  const { root: again } = await manage();
  env.calls.length = 0;
  again();
  await flush();
  expect(fetched()).toEqual([]);
  await store.serveRequested();
  expect(fetched().length).toBeGreaterThan(0);
});

test("rows stay with the error of a failed refresh; before the first load it says so", async () => {
  const { root } = await manage();
  env.fetch = async () => {
    throw new Error("network down");
  };
  await store.load();
  expect(rows(root())).toEqual(["c1", "c2", "c3"]);
  expect(texts(root()).join(" ")).toContain("network down");
  resetMod();
  expect(texts(root())).toContain("Loading...");
});

test("manage.open and the command open one window; manage:<uuid> names the object", async () => {
  world();
  const { get }: any = await import("../../mods/bakers/core/registry.js");
  await perform(["manage.open", "machines", "m1"]);
  get("command", "manage").run("");
  get("command", "manage").run("c1");
  const specs = env.calls.filter((c) => c.fn === "openOverlay").map((c) => c.args[0] as any);
  expect(specs[0]).toEqual({
    mod: "bakers",
    props: { view: "shell.manage", list: "machines", id: "m1" },
    kind: "window",
    key: "bakers.manage",
    width: 0.8,
    height: 0.8,
  });
  expect(specs[1].props).toEqual({ view: "shell.manage" });
  expect(specs[2].props).toEqual({ view: "shell.manage", id: "c1" });
  expect(get("command", "manage").label).toBe("Manage bakers");
});

test("an object asked for that is not known says so instead of showing another", async () => {
  const { root } = await manage({ list: "runners", id: "gone" });
  expect(chosen(root())).toBeNull();
  expect(texts(find(root(), "manage-detail"))).toEqual(["This runner is not known."]);
  key(root(), "down");
  expect(chosen(root())).toBe("c1");
});
