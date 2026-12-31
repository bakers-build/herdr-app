// The panel's row of tabs and the view of the chosen one.
import { beforeEach, expect, test } from "bun:test";
import { resetMod } from "../fixtures/shop";
import { click, env, find, load, mount, reset, runs, texts } from "../harness";

const registry: any = await import("../../mods/bakers/core/registry.js");
const { findNode }: any = await import("../../mods/bakers/core/herdr.js");
const { register }: any = await import("../../mods/bakers/shell/register.js");
const { div }: any = await import("gpui-kit");

let notesShown = true;
/** Only the shell, and a kind "thing" with two tabs and one of another kind. */
beforeEach(async () => {
  await load("bakers/main.js");
  reset();
  resetMod();
  registry._resetForTests();
  register();
  notesShown = true;
  registry.define("front.object", "thing", { id: () => "T1", label: () => "Thing", width: 1 });
  for (const [id, order, of] of [
    ["facts", 1, "thing"],
    ["notes", 0, "thing"],
    ["else", 0, "other"],
  ] as [string, number, string][]) {
    class View {
      render() {
        return div().child(`view of ${id}`);
      }
    }
    registry.define("route", `test.${id}`, { view: View });
    registry.define("side.tab", id, {
      of,
      order,
      label: () => id,
      route: `test.${id}`,
      shown: () => id !== "notes" || notesShown,
    });
  }
  findNode(env.layout, "center").active = "detail-thing";
});

const draw = async (view: string) => mount(await load("bakers/main.js"), { view });

test("the shown tabs of the object in front, in order; the first is chosen", async () => {
  const root = (await draw("shell.side")).render();
  expect(texts(root)).toEqual(["notes", "facts"]);
  expect(find(root, "side-tab-notes").calls.font_semibold).toBeDefined();
  expect(find(root, "side-tab-facts").calls.font_semibold).toBeUndefined();
  expect(texts((await draw("shell.side-body")).render())).toEqual(["view of notes"]);
});

test("a click chooses a tab; one no longer shown gives way to the first", async () => {
  const bar = await draw("shell.side");
  const body = await draw("shell.side-body");
  click(find(bar.render(), "side-tab-facts"));
  expect(texts(body.render())).toEqual(["view of facts"]);
  click(find(bar.render(), "side-tab-notes"));
  expect(texts(body.render())).toEqual(["view of notes"]);
  notesShown = false;
  expect(texts(bar.render())).toEqual(["facts"]);
  expect(find(bar.render(), "side-tab-facts").calls.font_semibold).toBeDefined();
  expect(texts(body.render())).toEqual(["view of facts"]);
});

test("a tab whose view is not registered draws an empty side", async () => {
  registry.define("side.tab", "gone", {
    of: "thing",
    order: -1,
    label: () => "gone",
    route: "test.none",
  });
  expect(texts((await draw("shell.side-body")).render())).toEqual([]);
});

test("with Herdr's tabs in front it draws Files and Changes", async () => {
  findNode(env.layout, "center").active = "main";
  const root = (await draw("shell.side")).render();
  expect(texts(root)).toEqual(["Files", "Changes"]);
  env.calls.length = 0;
  click(find(root, "side-tab-changes"));
  expect(runs()).toContainEqual(["layout.select", { stack: "panel-body", child: "changes" }]);
});
