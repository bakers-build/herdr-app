// The open project as the header shows it (front.object.head) and its Actions menu, which other
// modules add to (project.action).
import { beforeEach, expect, test } from "bun:test";
import { RUNNERS, world } from "../fixtures/runners";
import { resetMod } from "../fixtures/shop";
import { env, flush, load, reset } from "../harness";

const state: any = await import("../../mods/bakers/project/state.js");
const runners: any = await import("../../mods/bakers/runner/store.js");
const { perform }: any = await import("../../mods/bakers/core/actions.js");
const { head, actions }: any = await import("../../mods/bakers/project/presenter/head.js");

beforeEach(async () => {
  await load("bakers/main.js");
  reset();
  resetMod();
});

const SHOP = {
  id: "p1",
  name: "acme-shop",
  key: "ACMESHOP",
  workspace: { id: "w1", name: "Acme Inc", slug: "acme", group: "Acme group" },
};
async function loaded(project: any = SHOP, more: any = {}) {
  world({ jsonapi: { projects: [project], runners: [RUNNERS[0]], ...more } });
  await Promise.all([state.loadChoices(), runners.load()]);
  await flush();
}

test("its name, its group and its ticket key", async () => {
  await loaded();
  expect(head("p1")).toEqual({
    title: "acme-shop",
    facts: [
      { label: "Group", value: "Acme group" },
      { label: "Ticket key", value: "ACMESHOP", mono: true },
    ],
    links: [],
  });
});

test("without a group that fact is left out; an unknown project is called Project", async () => {
  await loaded({ ...SHOP, workspace: null });
  expect(head("p1").facts.map((f: any) => f.label)).toEqual(["Ticket key"]);
  expect(head("nope")).toEqual({ title: "Project", facts: [], links: [] });
});

test("New ticket and New thread, then the pin and Open on the web", async () => {
  await loaded();
  const items = actions("p1");
  expect(items.map((i: any) => i.label)).toEqual([
    "New ticket",
    "New thread",
    "Pin project",
    "Open on the web",
  ]);
  expect(items.map((i: any) => i.keys ?? null)).toEqual(["cmd-shift-N", null, null, null]);
  expect(items.map((i: any) => Boolean(i.separator))).toEqual([false, false, true, false]);
  expect(items[0].action).toEqual(["form.open", "create", { project: "p1" }]);
  expect(items[1].action).toEqual(["thread.new", "p1"]);
  env.calls.length = 0;
  await perform(items[3].action);
  expect(env.calls).toEqual([
    { fn: "exec", args: ["open", ["https://bakers.test/acme/project/acmeshop"]] },
  ]);
});

test("Pin project pins it, and then the entry unpins it", async () => {
  await loaded();
  const pin = () => actions("p1")[2];
  await perform(pin().action);
  expect(env.shared["bakers.pins"]).toEqual(["p1"]);
  expect(pin().label).toBe("Unpin project");
  await perform(pin().action);
  expect(env.shared["bakers.pins"]).toEqual([]);
  expect(pin().label).toBe("Pin project");
});

test("what cannot run says why", async () => {
  await loaded({ ...SHOP, workspace: null }, { runners: [] });
  const [, thread, , web] = actions("p1");
  expect(thread.reason).toBe("You have no runner in this project whose executor is herdr-core");
  expect(web.reason).toBe("The address of its web page is not known");
});

test("Spaces... of the project in front stands in cmd-K", async () => {
  const { all }: any = await import("../../mods/bakers/core/registry.js");
  const { findNode }: any = await import("../../mods/bakers/core/herdr.js");
  await loaded();
  const rows = () =>
    all("palette.rows")
      .filter((p: any) => !p.group)
      .flatMap((p: any) => p.rows(""));
  state.selectProject("p1");
  expect(rows()).toEqual([]);
  findNode(env.layout, "center").active = "detail-project";
  expect(rows()).toEqual([
    { key: "project-spaces", label: "Spaces...", action: ["spaces.open", "project", "p1"] },
  ]);
});
