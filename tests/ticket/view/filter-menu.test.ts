// The tree's filter dropdown (route ticket.filter): first the kinds, then the values of one.
import { beforeEach, expect, test } from "bun:test";
import { activeSpace, backend, resetMod } from "../../fixtures/shop";
import {
  click,
  cx,
  env,
  find,
  fireTimers,
  flush,
  key,
  load,
  mount,
  reset,
  texts,
} from "../../harness";

const store: any = await import("../../../mods/bakers/ticket/store.js");
const projects: any = await import("../../../mods/bakers/project/state.js");
const W1 = { id: "w1", name: "acme" };
const PROJECTS = [{ id: "p1", name: "shop", key: "SHOP", workspace: W1 }];
const TICKETS = [
  { id: "u1", identifier: "SHOP-1", title: "A", state: "plan", project: "p1", type: "bug" },
  { id: "u2", identifier: "SHOP-2", title: "B", state: "working", project: "p1", labels: ["ui"] },
];
const DEFAULT = {
  myRuns: false,
  mine: false,
  states: [] as string[],
  label: null,
  type: null,
  project: null,
};

beforeEach(() => {
  reset();
  resetMod();
  activeSpace();
});

async function open(extra: any = {}, props: any = {}) {
  backend({
    jsonapi: {
      projects: PROJECTS,
      tickets: TICKETS,
      catalog: { labels: ["auto", "idea"], types: ["bug", "chore"] },
      ...extra,
    },
  });
  await store.ready(); // the tree reads what the dropdown shows
  await projects.loadChoices();
  await flush();
  const copy = mount(await load("bakers/main.js"), {
    view: "ticket.filter",
    overlay: "overlay-7",
    ...props,
  });
  await flush();
  copy.render();
  env.calls.length = 0;
  return copy;
}
const items = (copy: any) => copy.inner.items();
const labels = (copy: any) => items(copy).map((i: any) => i.label);
const pick = (copy: any, label: string) => {
  const at = items(copy).find((i: any) => i.label === label);
  click(find(copy.render(), `pick-${at.key}`));
};
const closed = () => env.calls.some((c) => c.fn === "closeOverlay");

test("first the kinds, each with what is chosen; it only adds: nothing there lets go of all", async () => {
  const copy = await open();
  expect(labels(copy)).toEqual(["State", "Label", "Type", "Mine", "My runs", "Project"]);
  env.shared["bakers.filter"] = { ...DEFAULT, states: ["plan", "working"], label: "ui" };
  expect(items(copy).map((i: any) => [i.label, i.hint])).toEqual([
    ["State", "Plan, Working"],
    ["Label", "ui"],
    ["Type", undefined],
    ["Mine", undefined],
    ["My runs", undefined],
    ["Project", undefined],
  ]);
});

test("State stays open, so that several can be chosen, each marked", async () => {
  const copy = await open();
  const marked = () => items(copy).flatMap((i: any) => (i.current ? [i.label] : []));
  pick(copy, "State");
  expect(marked()).toEqual(["Open"]);
  pick(copy, "Working");
  pick(copy, "Plan");
  await flush();
  expect(env.shared["bakers.filter"]).toEqual({ ...DEFAULT, states: ["plan", "working"] });
  expect(marked()).toEqual(["Plan", "Working"]);
  pick(copy, "Recently closed");
  await flush();
  expect(marked()).toEqual(["Recently closed"]);
  expect(closed()).toBe(false);
});

test("opened for a kind it starts with that kind's values", async () => {
  const copy = await open({}, { kind: "label" });
  expect(labels(copy)).toEqual(["auto", "idea", "ui"]);
  expect(copy.inner.input.focused).toBe(true);
});

test("a kind leads to its values with their numbers; a value is set and closes it", async () => {
  const copy = await open();
  pick(copy, "Type");
  expect(closed()).toBe(false);
  expect(items(copy).map((i: any) => [i.label, i.hint])).toEqual([
    ["bug", "1"],
    ["chore", "0"],
  ]);
  expect(texts(find(copy.render(), "filter-back"))).toContain("Type");
  pick(copy, "bug");
  await flush();
  expect(env.shared["bakers.filter"]).toEqual({ ...DEFAULT, type: "bug" });
  expect(closed()).toBe(true);
});

test("State has every state and Recently closed; Mine its one value; neither has a search", async () => {
  const copy = await open();
  pick(copy, "State");
  expect(labels(copy)).toEqual([
    "Open",
    "Qualification",
    "Plan",
    "Working",
    "Review",
    "Recently closed",
  ]);
  expect(items(copy)[0].current).toBe(true);
  expect(find(copy.render(), "picker-search")).toBeUndefined();
  click(find(copy.render(), "filter-back"));
  expect(labels(copy)[0]).toBe("State");
  pick(copy, "Mine");
  expect(labels(copy)).toEqual(["Assigned to me"]);
  expect(find(copy.render(), "picker-search")).toBeUndefined();
  pick(copy, "Assigned to me");
  await flush();
  expect(env.shared["bakers.filter"]).toEqual({ ...DEFAULT, mine: true });
});

test("the values of Label are searched; Enter takes the row the keys are on", async () => {
  const copy = await open();
  pick(copy, "Label");
  expect(labels(copy)).toEqual(["auto", "idea", "ui"]);
  expect(copy.inner.input.focused).toBe(true);
  copy.inner.input.type("I");
  expect(labels(copy)).toEqual(["idea", "ui"]);
  key(copy.render(), "down");
  copy.inner.input.handlers.submit({}, cx());
  await flush();
  expect(env.shared["bakers.filter"]).toEqual({ ...DEFAULT, label: "ui" });
  expect(closed()).toBe(true);
});

test("a search without a value says so", async () => {
  const copy = await open();
  pick(copy, "Label");
  copy.inner.input.type("zzz");
  expect(items(copy)).toMatchObject([{ label: 'No label matches "zzz"', disabled: true }]);
});

test("a chosen value chosen again is let go", async () => {
  env.shared["bakers.filter"] = { ...DEFAULT, label: "ui" };
  const copy = await open();
  pick(copy, "Label");
  expect(items(copy).find((i: any) => i.label === "ui").current).toBe(true);
  pick(copy, "ui");
  await flush();
  expect(env.shared["bakers.filter"]).toEqual(DEFAULT);
});

test("the keys go in and back: Enter or Right, Left; the back row starts the kinds where they were", async () => {
  const copy = await open();
  key(copy.render(), "down"); // Label
  key(copy.render(), "right");
  expect(labels(copy)).toEqual(["auto", "idea", "ui"]);
  copy.inner.input.type("au");
  key(copy.render(), "left"); // the text's own key
  expect(labels(copy)).toEqual(["auto"]);
  copy.inner.input.type("");
  key(copy.render(), "left");
  expect(labels(copy)).toEqual(["State", "Label", "Type", "Mine", "My runs", "Project"]);
  key(copy.render(), "enter"); // still on Label
  expect(labels(copy)).toEqual(["auto", "idea", "ui"]);
  copy.inner.input.type("x");
  key(copy.render(), "escape");
  expect(closed()).toBe(true);
});

test("the back way empties the search and gives the list the keyboard", async () => {
  const copy = await open();
  pick(copy, "Label");
  copy.inner.input.type("ui");
  copy.inner.handle.focused = false;
  click(find(copy.render(), "filter-back"));
  expect(copy.inner.handle.focused).toBe(true);
  expect(copy.inner.typing).toBe(false);
  pick(copy, "Type");
  expect(labels(copy)).toEqual(["bug", "chore"]);
});

test("the late keyboard claim takes the search once its values show", async () => {
  const copy = await open();
  key(copy.render(), "down");
  key(copy.render(), "enter");
  copy.inner.input.focused = false;
  fireTimers();
  expect(copy.inner.input.focused).toBe(true);
});

test("without any label the step says why", async () => {
  const copy = await open({ catalog: { labels: [], types: [] }, tickets: [TICKETS[0]] });
  pick(copy, "Label");
  expect(items(copy)).toMatchObject([{ label: "No labels in this workspace", disabled: true }]);
});

// cw, HERDRAPP-68: the click changed the step, but nothing drew it.
test("a click on a kind, and on a value, has the dropdown drawn anew", async () => {
  const copy = await open();
  let redraws = 0;
  const c = { stop_propagation() {}, notify: () => redraws++ };
  find(copy.render(), "pick-state").calls.on_click[0]({}, c);
  expect(labels(copy)[0]).toBe("Open");
  expect(redraws).toBe(1);
});

/** Two workspaces, a project in each, and one without open tickets. */
const TWO = {
  projects: [
    ...PROJECTS,
    { id: "p2", name: "Api", key: "API", workspace: { id: "w2", name: "zeta" } },
    { id: "p3", name: "empty", key: "NIL", workspace: W1 },
  ],
  tickets: [
    ...TICKETS,
    { id: "u3", identifier: "API-1", title: "C", state: "plan", project: "p2" },
  ],
};

test("Project lists the projects with open tickets and their number, searched; one is set", async () => {
  const copy = await open(TWO);
  pick(copy, "Project");
  expect(items(copy).map((i: any) => [i.label, i.hint])).toEqual([
    ["Api · zeta", "1"],
    ["shop · acme", "2"],
  ]);
  expect(copy.inner.input.focused).toBe(true);
  copy.inner.input.type("SHO");
  expect(labels(copy)).toEqual(["shop · acme"]);
  copy.inner.input.handlers.submit({}, cx());
  await flush();
  expect(env.shared["bakers.filter"]).toEqual({ ...DEFAULT, project: "p1" });
  expect(closed()).toBe(true);
});

test("the chosen project is named at the first step and let go when chosen again", async () => {
  env.shared["bakers.filter"] = { ...DEFAULT, project: "p1", states: ["plan"] };
  const copy = await open();
  expect(items(copy).find((i: any) => i.label === "Project").hint).toBe("shop");
  pick(copy, "Project");
  expect(items(copy)).toMatchObject([{ label: "shop", hint: "1", current: true }]);
  pick(copy, "shop");
  await flush();
  expect(env.shared["bakers.filter"]).toEqual({ ...DEFAULT, states: ["plan"] });
});

test("without a project to choose the step says why", async () => {
  const copy = await open({ tickets: [] });
  pick(copy, "Project");
  expect(items(copy)).toMatchObject([{ label: "No project has open tickets", disabled: true }]);
  copy.inner.input.type("x");
  expect(items(copy)).toMatchObject([{ label: "No project has open tickets", disabled: true }]);
});

test("while the projects load, or when they cannot be read, the step says so", async () => {
  const copy = await open({ tickets: [] });
  projects._resetForTests();
  pick(copy, "Project");
  expect(items(copy)).toMatchObject([{ label: "Loading projects", disabled: true }]);
  env.fetch = async () => new Response("down", { status: 500 }) as any;
  await projects.loadChoices().catch(() => {});
  expect(items(copy)).toMatchObject([
    { label: expect.stringContaining("Projects could not be loaded"), disabled: true },
  ]);
});

test("Project waits for the tickets, and says when they cannot be read", async () => {
  backend({ jsonapi: { projects: PROJECTS, tickets: TICKETS } });
  await projects.loadChoices();
  const copy = mount(await load("bakers/main.js"), { view: "ticket.filter", overlay: "overlay-7" });
  pick(copy, "Project");
  expect(store.getStore().updated).toBe(null);
  expect(items(copy)).toMatchObject([{ label: "Loading projects", disabled: true }]);
  env.fetch = async () => new Response("down", { status: 500 }) as any;
  await store.getStore().refresh();
  await flush();
  expect(store.loadError()).not.toBe(null);
  expect(items(copy)).toMatchObject([
    { label: expect.stringContaining("could not be loaded"), disabled: true },
  ]);
});

test("My runs has one value with its number, set and let go", async () => {
  const runs = [{ id: "r1", state: "running", agent: "claude", closed: false, runner: "c1" }];
  const copy = await open({ tickets: [{ ...TICKETS[0], runs }, TICKETS[1]] });
  pick(copy, "My runs");
  expect(items(copy).map((i: any) => [i.label, i.hint])).toEqual([["On my runners", "1"]]);
  expect(find(copy.render(), "picker-search")).toBeUndefined();
  pick(copy, "On my runners");
  await flush();
  expect(env.shared["bakers.filter"]).toEqual({ ...DEFAULT, myRuns: true });
  click(find(copy.render(), "filter-back"));
  expect(items(copy).find((i: any) => i.label === "My runs").hint).toBe("On");
});

test("its rows are as wide as on its board, 2 px wider than those of a menu", async () => {
  expect(find((await open()).render(), "picker").calls.w).toEqual([240]);
});
