import { beforeEach, expect, test } from "bun:test";
import { activeSpace, backend, resetMod } from "../../fixtures/shop";
import { click, env, find, flush, load, mount, reset, runs, tools } from "../../harness";

const writes = () => tools().filter(([t]) => !/_(read|list|search)$/.test(t));
const writeTools = {
  bakers_comment_publish: { id: "c9" },
  bakers_ticket_transition: {},
  bakers_ticket_update: {},
  bakers_run_cancel: {},
  bakers_ticket_create: { identifier: "SHOP-70", state: "qualification" },
};

beforeEach(() => {
  reset();
  resetMod();
});

async function open(props: any, extra: Record<string, unknown> = {}) {
  activeSpace();
  backend({ ...writeTools, ...extra });
  const Bakers = await load("bakers/main.js");
  const copy = mount(Bakers, { overlay: "overlay-7", ...props });
  await flush();
  env.calls.length = 0;
  return copy;
}

const closed = () => env.calls.some((c) => c.fn === "closeOverlay" && c.args[0] === "overlay-7");

test("New ticket creates with the project and an existing ticket's workflow, then opens it pinned", async () => {
  const copy = await open({ view: "dialog", form: "create" });
  copy.inner.inputs.input("title").type("Show stock on the product page");
  copy.inner.inputs.input("description").type("Customers ask.");
  click(find(copy.render(), "type-feature"));
  click(find(copy.render(), "primary"));
  await flush();
  expect(writes()).toEqual([
    [
      "bakers_ticket_create",
      {
        title: "Show stock on the product page",
        project: "p1",
        workflow: "bb_work",
        type: "feature",
        description: "Customers ask.",
      },
    ],
  ]);
  expect(env.shared["bakers.selected"]).toBe("SHOP-70");
  expect(runs()).toContainEqual(["layout.select", { stack: "panel-body", child: "ticket" }]);
  expect(runs()).toContainEqual(["layout.show", { id: "panel" }]);
  expect(runs().some((r: any) => r[0] === "tab.new")).toBe(false);
  expect(closed()).toBe(true);
});

// HERDRAPP-51 AC6: New ticket asks for its project unless exactly one project is chosen.
const PROJECTS = [
  { id: "p1", name: "acme-shop", key: "ACMESHOP", workspace: { id: "w1", name: "acme" } },
  { id: "p2", name: "shop", key: "BSHOP", workspace: { id: "w2", name: "beta" } },
  { id: "p3", name: "shop", key: "CSHOP", workspace: { id: "w3", name: "gamma" } },
];
const TICKETS = [
  { id: "a1", identifier: "SHOP-1", title: "One", state: "plan", labels: [], project: "p1" },
  { id: "b1", identifier: "BSHOP-1", title: "Two", state: "plan", labels: [], project: "p2" },
];

/** The dialog for New ticket, with the project list loaded as the window task does. */
async function createDialog(chosen: string[], selected: string | null = null) {
  env.shared["bakers.projects"] = chosen;
  if (selected) env.shared["bakers.selected"] = selected;
  activeSpace();
  backend({ ...writeTools, jsonapi: { projects: PROJECTS, tickets: TICKETS } });
  const state: any = await import("../../../mods/bakers/project/state.js");
  const store: any = await import("../../../mods/bakers/ticket/store.js");
  await state.loadChoices();
  await store.ready();
  const Bakers = await load("bakers/main.js");
  const copy = mount(Bakers, { overlay: "overlay-7", view: "dialog", form: "create" });
  await flush();
  env.calls.length = 0;
  return copy;
}

const projectChoices = (copy: any) =>
  copy.inner.def.fields.find((f: any) => f.name === "project")?.options ?? null;

async function submit(copy: any) {
  copy.inner.inputs.input("title").type("New thing");
  click(find(copy.render(), "primary"));
  await flush();
  return writes().find(([t]) => t === "bakers_ticket_create")?.[1];
}

test("AC6 with exactly one chosen project there is no project field and that project is used", async () => {
  const copy = await createDialog(["p2"]);
  expect(projectChoices(copy)).toBeNull();
  expect((await submit(copy))?.project).toBe("p2");
});

test("AC6 with none chosen every project is offered, the selected ticket's project first", async () => {
  const copy = await createDialog([], "BSHOP-1");
  expect(projectChoices(copy)).toEqual(["acme / acme-shop", "beta / shop", "gamma / shop"]);
  expect(copy.inner.state.values.project).toBe("beta / shop");
  expect((await submit(copy))?.project).toBe("p2");
});

test("AC6 with several chosen only those are offered; a click picks one", async () => {
  const copy = await createDialog(["p1", "p3"]);
  expect(projectChoices(copy)).toEqual(["acme / acme-shop", "gamma / shop"]);
  click(find(copy.render(), "project-gamma / shop"));
  expect((await submit(copy))?.project).toBe("p3");
});

test("two projects with the same workspace and name keep distinct labels", async () => {
  const { projectOptions } = await import("../../../mods/bakers/ticket/form/create.js");
  const acme = { uuid: "w", name: "acme", slug: "acme" };
  const same = [
    { uuid: "aaaaaaaa-1", name: "shop", key: "SHOP", workspace: acme },
    { uuid: "bbbbbbbb-2", name: "shop", key: "SHOPB", workspace: acme },
  ];
  const options = projectOptions(same);
  expect([...options.keys()]).toEqual(["acme / shop", "acme / shop · bbbbbbbb"]);
  expect([...options.values()]).toEqual(["aaaaaaaa-1", "bbbbbbbb-2"]);
});
