// The modal Spaces (route runner.spaces): a row per runner that opens or shows a space.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { RUNNERS, type World, world } from "../fixtures/runners";
import { resetMod } from "../fixtures/shop";
import {
  click,
  env,
  find,
  fireTimers,
  flush,
  key,
  mount,
  reset,
  runs,
  texts,
  walk,
} from "../harness";

const store: any = await import("../../mods/bakers/runner/store.js");
const projects: any = await import("../../mods/bakers/project/state.js");
const { define, get }: any = await import("../../mods/bakers/core/registry.js");
const { perform }: any = await import("../../mods/bakers/core/actions.js");
const { tokens }: any = await import("../../mods/bakers/ui/theme.js");
const signals: any = await import("../../mods/bakers/core/signal.js");

beforeEach(() => {
  reset();
  resetMod();
});
afterEach(() => setSystemTime());

const SPACE = { name: "renamed", machine: null, active: false, tabs: [] };
let w: World;
async function served(jsonapi: any = {}) {
  w = world({ jsonapi: { projects: [{ id: "p1", name: "acme-shop", key: "SHOP" }], ...jsonapi } });
  await Promise.all([store.load(), projects.loadChoices()]);
}
/** The modal as Herdr opens it. */
function modal(of = "project", id = "p1") {
  const View = get("route", "runner.spaces").view;
  return mount(View, { view: "runner.spaces", of, id, overlay: "o1" });
}
async function opened(jsonapi: any = {}) {
  await served(jsonapi);
  const view = modal();
  env.calls.length = 0;
  return view;
}
/** The fill of every dot; a hollow one has none. */
const dotFills = (root: any) => {
  const fills: unknown[] = [];
  walk(root, (n) => {
    if (n.calls.rounded_full) fills.push(n.calls.bg?.[0]);
  });
  return fills;
};
const closed = () => env.calls.filter((c) => c.fn === "closeOverlay").map((c) => c.args);
const spaceCalls = () => runs().filter(([name]: any) => name.startsWith("space."));

test("spaces.open opens the modal for one object", () => {
  void perform(["spaces.open", "project", "p1"]);
  expect(env.calls).toEqual([
    {
      fn: "openOverlay",
      args: [
        {
          mod: "bakers",
          kind: "dialog",
          modal: true,
          width: 560,
          props: { view: "runner.spaces", of: "project", id: "p1" },
        },
      ],
    },
  ]);
});

test("AC1, AC2: rows with machine and folder stand in the first frame, this computer first", async () => {
  const root = (await opened()).render();
  expect(texts(root)[0]).toBe("Spaces: acme-shop");
  expect(texts(find(root, "space-c2")).slice(-3)).toEqual([
    "This computer",
    "/work/acme-shop",
    "Open",
  ]);
  expect(texts(find(root, "space-c1")).slice(-3)).toEqual([
    "cw-framework",
    "/projects/acme-shop",
    "Open",
  ]);
  const all = texts(root);
  expect(all.indexOf("This computer")).toBeLessThan(all.indexOf("cw-framework"));
});

test("AC4: one runner also gets the modal, with its row", async () => {
  const root = (await opened({ runners: [RUNNERS[0]] })).render();
  expect(find(root, "space-c1-open").calls.on_click).toBeDefined();
});

test("AC3: Open makes the space and closes the modal", async () => {
  const view = await opened();
  click(find(view.render(), "space-c1-open"));
  expect(closed()).toEqual([["o1"]]);
  await flush();
  expect(spaceCalls()).toEqual([
    ["space.new", { name: "acme-shop", folder: "/projects/acme-shop", machine: "worker" }],
  ]);
});

test("AC3: Show stands where the folder has a space, leads there and closes the modal", async () => {
  const view = await opened();
  env.spaces = [{ ...SPACE, id: "s7", folder: "/work/acme-shop/" }];
  const root = view.render();
  expect(find(root, "space-c2-open")).toBeUndefined();
  expect(find(root, "space-c1-show")).toBeUndefined();
  click(find(root, "space-c2-show"));
  expect(closed()).toEqual([["o1"]]);
  await flush();
  expect(spaceCalls()).toEqual([["space.select", { id: "s7" }]]);
});

test("the check of the folder outlives the modal: the status block takes it", async () => {
  const view = await opened();
  signals.takeWork({ spawn() {} }); // a status block is there
  click(find(view.render(), "space-c2-open"));
  await flush();
  expect(runs()).toEqual([["bakers.work"]]);
  const { cx } = await import("../harness");
  signals.takeWork(cx());
  await flush();
  expect(spaceCalls()).toHaveLength(1);
});

test("AC5: a runner without a folder has Open off, with the reason below", async () => {
  const root = (await opened({ runners: [{ ...RUNNERS[1], folder: null }] })).render();
  expect(find(root, "space-c2-open").calls.disabled).toEqual([true]);
  expect(find(root, "space-c2-open").calls.on_click).toBeUndefined();
  expect(texts(find(root, "space-c2"))).toContain("The folder of this runner is not known");
});

test("AC5: without a row the modal says why", async () => {
  expect(texts((await opened({ runners: [] })).render())).toContain("This project has no runner");
});

test("another person's runner names its owner", async () => {
  const view = await opened();
  expect(texts(view.render())).not.toContain("vps");
  env.machines = [...env.machines, { name: "vps", layout: "ready" }];
  const row = texts(find(view.render(), "space-c3"));
  expect(row).toContain("vps");
  expect(row).toContain("of pg");
  expect(texts(find(view.render(), "space-c2")).join()).not.toContain("of ");
});

test("AC9, AC11: drawing touches no space, and the modal has no way to close one", async () => {
  const view = await opened();
  env.spaces = [{ ...SPACE, id: "s7", folder: "/work/acme-shop" }];
  view.render();
  fireTimers(300);
  await flush();
  expect(spaceCalls()).toEqual([]);
  expect(texts(view.render()).join()).not.toMatch(/Close space/i);
});

test("it redraws when a space, a machine or a runner changes, and only then", async () => {
  await opened();
  let notified = 0;
  const changed = () => {
    notified = 0;
    for (const t of env.timers.filter((x) => x.every))
      t.fn({ notify: () => notified++, spawn() {} });
    return notified;
  };
  expect(changed()).toBe(0);
  env.spaces = [{ ...SPACE, id: "s7", folder: "/work/acme-shop" }];
  expect(changed()).toBe(1);
  expect(changed()).toBe(0);
  env.machines = [{ name: null, layout: "ready" }];
  expect(changed()).toBe(1);
  w.runners[1].status = "offline";
  await store.load();
  expect(changed()).toBe(1);
  store.enqueue("start", "c2");
  expect(changed()).toBe(1);
});

test("without a row it redraws when the reason changes", async () => {
  await opened({ runners: [RUNNERS[0]] });
  const worker = (layout: string) => {
    env.machines = [{ name: "worker", layout }];
  };
  let notified = 0;
  const poll = () => {
    for (const t of env.timers.filter((x) => x.every))
      t.fn({ notify: () => notified++, spawn() {} });
  };
  worker("loading");
  poll();
  notified = 0;
  worker("unavailable");
  poll();
  expect(notified).toBe(1);
});

test("Close and Esc close it", async () => {
  const view = await opened();
  click(find(view.render(), "spaces-close"));
  expect(closed()).toEqual([["o1"]]);
  expect(view.handle.focused).toBe(true); // Esc reaches it
  key(view.render(), "escape");
  expect(closed()).toHaveLength(2);
});

test("AC14: with controls a row starts and stops its runner; without, it only says its state", async () => {
  const view = await opened();
  expect(find(view.render(), "runner-c1-start")).toBeDefined();
  const rows = () => get("spaces.of", "project").rows("p1");
  define("spaces.of", "thing", {
    title: () => "SHOP-1",
    rows,
    empty: () => "nothing",
    controls: false,
  });
  const root = modal("thing", "x").render();
  expect(texts(root)[0]).toBe("Spaces: SHOP-1");
  expect(find(root, "runner-c1-start")).toBeUndefined();
  expect(texts(find(root, "space-c1"))).toEqual([
    "cw-framework · acme-shop",
    "offline",
    "cw-framework",
    "/projects/acme-shop",
    "Open",
  ]);
});

test("an online runner has the same dot with and without controls: the running green", async () => {
  await opened();
  const { rows } = get("spaces.of", "project");
  define("spaces.of", "thing", {
    title: () => "SHOP-1",
    rows: () => rows("p1"),
    empty: () => "",
    controls: false,
  });
  for (const [of, id] of [
    ["project", "p1"],
    ["thing", "x"],
  ]) {
    const row = find(modal(of, id).render(), "space-c2");
    expect([of, dotFills(row)]).toEqual([of, [tokens().working]]);
  }
});

test("a kind nobody registered says so instead of failing", () => {
  expect(texts(modal("nope", "x").render())).toContain("bakers: no spaces of nope");
});

test("a row that cannot make a space shows the one that is there, and makes none", async () => {
  await opened();
  const row = { ...get("spaces.of", "project").rows("p1")[0], reason: "worked in a VM" };
  define("spaces.of", "thing", {
    title: () => "T",
    rows: () => [row],
    empty: () => "",
    controls: false,
  });
  env.spaces = [{ ...SPACE, id: "s7", folder: "/work/acme-shop" }];
  const view = modal("thing", "x");
  const show = find(view.render(), "space-c2-show");
  env.spaces = []; // gone between drawing and click
  env.calls.length = 0;
  click(show);
  await flush();
  expect(spaceCalls()).toEqual([]);
  expect(env.calls.filter((c) => c.fn === "notify").map((c: any) => c.args[0].body)).toEqual([
    "worked in a VM",
  ]);
});

test("while a folder is being checked a second Open makes no second space, and the row says so", async () => {
  const view = await opened();
  let release = () => {};
  const gate = new Promise<void>((r) => {
    release = r;
  });
  w.folder = async () => {
    await gate;
    return { code: 0, stdout: "", stderr: "" };
  };
  const open = find(view.render(), "space-c1-open");
  click(open);
  await flush();
  const again = modal();
  const root = again.render();
  expect(find(root, "space-c1-open").calls.on_click).toBeUndefined();
  expect(texts(find(root, "space-c1"))).toContain("The folder is being checked…");
  expect(find(root, "space-c2-open").calls.on_click).toBeDefined(); // another folder is free
  click(open);
  await flush();
  release();
  await flush();
  expect(spaceCalls()).toHaveLength(1);
});

test("a check that failed, or that its copy never ended, leaves Open free again", async () => {
  const view = await opened();
  const free = () => find(modal().render(), "space-c1-open").calls.on_click !== undefined;
  w.folder = async () => ({ code: 255, stdout: "", stderr: "connection closed" });
  click(find(view.render(), "space-c1-open"));
  await flush();
  expect(free()).toBe(true);
  w.folder = () => new Promise(() => {});
  click(find(view.render(), "space-c1-open"));
  await flush();
  expect(free()).toBe(false);
  setSystemTime(Date.now() + 31_000); // longer than both its questions may take
  expect(free()).toBe(true);
  expect(spaceCalls()).toEqual([]);
});

test("a later read of the runners that fails stands above the rows it left", async () => {
  const view = await opened();
  const real = env.fetch;
  env.fetch = async () => {
    throw new Error("network down");
  };
  await store.load();
  const said = texts(view.render());
  const at = said.findIndex((x) => x.startsWith("The runners could not be read: "));
  expect(at).toBeGreaterThan(0);
  expect(said[at]).toContain("network down");
  expect(at).toBeLessThan(said.indexOf("This computer"));
  env.fetch = real;
  await store.load();
  expect(texts(view.render()).join()).not.toContain("could not be read");
});

test("until Herdr lists the space just made, a second Open makes no second one", async () => {
  const view = await opened();
  const open = find(view.render(), "space-c1-open");
  click(open);
  await flush();
  const again = modal();
  expect(texts(find(again.render(), "space-c1"))).toContain("The space is being made…");
  click(open);
  await flush();
  expect(spaceCalls()).toHaveLength(1);
  env.spaces = [{ ...SPACE, id: "s7", folder: "/projects/acme-shop", machine: "worker" }];
  expect(find(again.render(), "space-c1-show").calls.on_click).toBeDefined();
  env.spaces = []; // closed again: it may be made anew
  expect(find(again.render(), "space-c1-open").calls.on_click).toBeDefined();
});

test("a space that never comes leaves Open free after a while", async () => {
  const view = await opened();
  click(find(view.render(), "space-c1-open"));
  await flush();
  setSystemTime(Date.now() + 31_000);
  expect(find(view.render(), "space-c1-open").calls.on_click).toBeDefined();
});

test("it redraws when a check begins or ends, and when the runners cannot be read", async () => {
  const view = await opened();
  /** Whether the look every 300 ms has the modal drawn anew. */
  const redrawn = () => {
    let notified = 0;
    for (const t of env.timers.filter((x) => x.every))
      t.fn({ notify: () => notified++, spawn() {} });
    return notified > 0;
  };
  redrawn();
  let release = () => {};
  w.folder = () =>
    new Promise((ok) => {
      release = () => ok({ code: 255, stdout: "", stderr: "closed" });
    });
  click(find(view.render(), "space-c1-open"));
  await flush();
  expect(redrawn()).toBe(true);
  expect(redrawn()).toBe(false);
  release();
  await flush();
  expect(redrawn()).toBe(true);
  env.fetch = async () => {
    throw new Error("network down");
  };
  await store.load();
  expect(redrawn()).toBe(true);
});
