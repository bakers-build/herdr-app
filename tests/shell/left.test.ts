// The row of tabs above an open object's own content, and the badges of a strip.
import { beforeEach, expect, test } from "bun:test";
import { activeSpace, backend, resetMod, settled, ticketWindow } from "../fixtures/shop";
import { click, find, key, load, mount, reset, runs, texts } from "../harness";

const { tabStrip }: any = await import("../../mods/bakers/ui/components/tab-strip.js");
const { openProject }: any = await import("../../mods/bakers/project/state.js");
const { leftShows }: any = await import("../../mods/bakers/core/left.js");

beforeEach(() => {
  reset();
  resetMod();
});
const row = async (kind: string) =>
  mount(await load("bakers/main.js"), { view: "shell.left", kind });
const strong = (root: any, id: string) => Boolean(find(root, `left-tab-${id}`).calls.bg);

test("a ticket has Description, and Plan and Summary only with such a comment", async () => {
  await ticketWindow("SHOP-41");
  expect(texts((await row("ticket")).render())).toEqual(["Description"]);
  await ticketWindow("SHOP-56");
  const copy = await row("ticket");
  expect(texts(copy.render())).toEqual(["Description", "Plan"]);
  expect([strong(copy.render(), "description"), strong(copy.render(), "plan")]).toEqual([
    true,
    false,
  ]);
  click(find(copy.render(), "left-tab-plan"));
  expect([strong(copy.render(), "description"), strong(copy.render(), "plan")]).toEqual([
    false,
    true,
  ]);
});

test("a project has Conversation and Overview, each its own block in the middle", async () => {
  activeSpace();
  backend();
  const copy = await row("project");
  openProject("p1");
  await settled();
  expect(texts(copy.render())).toEqual(["Conversation", "Overview"]);
  expect([leftShows("thread-stack"), leftShows("project-overview")]).toEqual([true, false]);
  click(find(copy.render(), "left-tab-overview"));
  expect(runs()).toContainEqual([
    "layout.select",
    { stack: "project-body", child: "project-overview" },
  ]);
  expect([leftShows("thread-stack"), leftShows("project-overview")]).toEqual([false, true]);
  key(copy.render(), "d");
  expect(leftShows("thread-stack")).toBe(true);
});

test("the row is empty with no ticket open", async () => {
  expect(texts((await row("ticket")).render())).toEqual([]);
});

test("a strip badges how many there are, nothing for 0", () => {
  const tab = (id: string, count?: number) => ({ id, label: id, count, on: false, choose() {} });
  const root = tabStrip("s", "t", [tab("a", 6), tab("b", 0), tab("c")]);
  expect(texts(root)).toEqual(["a", "6", "b", "c"]);
});
