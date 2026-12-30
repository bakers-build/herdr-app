// cmd-K, Spaces and terminals: every space and its tabs, so that Herdr's own terminals stay
// reachable while an open object is in front. A choice brings them to the front.
import { beforeEach, expect, test } from "bun:test";
import { activeSpace, backend, resetMod } from "../fixtures/shop";
import { env, flush, key, load, mount, reset, runs, texts, walk } from "../harness";

const { findNode }: any = await import("../../mods/bakers/core/herdr.js");

beforeEach(() => {
  reset();
  resetMod();
});

const tab = (id: string, name: string, active = false) => ({ id, name, index: 1, active });

/** cmd-K with two spaces, the second's tabs as given. */
async function palette(more: any[] = [tab("t8", "logs", true), tab("t9", "tb2")]) {
  activeSpace();
  backend();
  env.spaces = [
    { id: "s1", name: "shop", folder: "/w", active: true, tabs: [tab("t1", "build", true)] },
    { id: "s2", name: "infra", folder: "/i", machine: "worker", active: false, tabs: more },
  ] as any;
  env.panes = [{ pane: "p9", tab: "t9", program: { name: "vim" } }] as any;
  findNode(env.layout, "center").active = "detail-ticket";
  const copy = mount(await load("bakers/main.js"), {
    view: "ticket.actions",
    ticket: null,
    overlay: "o",
  });
  await flush();
  env.calls.length = 0;
  return copy;
}
const rows = (root: any) => {
  const out: string[] = [];
  walk(root, (n) => {
    if (/^(space|tab)-/.test(String(n.calls.id?.[0]))) out.push(texts(n).filter(Boolean).join(" "));
  });
  return out;
};

test("every space and its tabs stand under Spaces and terminals", async () => {
  const root = (await palette()).render();
  expect(texts(root)).toContain("Spaces and terminals");
  expect(rows(root)).toEqual([
    "shop",
    "shop · build",
    "infra (worker)",
    "infra (worker) · logs",
    "infra (worker) · vim",
  ]);
});

test("typing filters them; without spaces the group is not there", async () => {
  const copy = await palette();
  copy.inner.input.type("infra logs");
  expect(rows(copy.render())).toEqual(["infra (worker) · logs"]);
  env.spaces = [];
  copy.inner.input.type("");
  expect(texts(copy.render())).not.toContain("Spaces and terminals");
});

test("a chosen tab comes to the front with its space, also when it is the active one", async () => {
  const copy = await palette();
  copy.inner.input.type("infra logs");
  copy.render();
  key(copy.render(), "enter");
  await flush();
  expect(runs()[0]).toEqual(["layout.select", { stack: "center", child: "main" }]);
  expect(runs().slice(-2)).toEqual([
    ["space.select", { id: "s2" }],
    ["tab.select", { id: "t8" }],
  ]);
  expect(env.shared["bakers.front"]).toMatchObject({ front: "terminals" });
  env.shared["bakers.front"] = undefined; // the detail is in front again
  const again = await palette();
  again.inner.input.type("shop build");
  again.render();
  key(again.render(), "enter");
  await flush();
  expect(runs()[0]).toEqual(["layout.select", { stack: "center", child: "main" }]);
  expect(runs().at(-1)).toEqual(["tab.select", { id: "t1" }]);
});

test("a chosen space comes to the front on its own active tab", async () => {
  const copy = await palette();
  copy.inner.input.type("infra");
  copy.render();
  key(copy.render(), "enter");
  await flush();
  expect(runs()[0]).toEqual(["layout.select", { stack: "center", child: "main" }]);
  expect(runs().at(-1)).toEqual(["space.select", { id: "s2" }]);
});
