import { expect, test } from "bun:test";
import { waitFor } from "./e2e/herdr";
import { SCENES, type Scene, type SceneWindow, scenesOf } from "./shots/scenes";

const show = async () => {};
const scenes: Scene[] = [
  { name: "kept", title: "Kept", show },
  { name: "new", title: "New", only: { ticket: "HERDRAPP-7", side: "after" }, show },
  { name: "gone", title: "Gone", only: { ticket: "HERDRAPP-7", side: "before" }, show },
];
const names = (side: "before" | "after", ticket: string) =>
  scenesOf(scenes, side, ticket).map((s) => s.name);

test("the ticket that adds or removes a view shoots it on its one side", () => {
  expect(names("before", "HERDRAPP-7")).toEqual(["kept", "gone"]);
  expect(names("after", "HERDRAPP-7")).toEqual(["kept", "new"]);
});

test("for another ticket the added view exists on both sides and the removed one on neither", () => {
  expect(names("before", "HERDRAPP-8")).toEqual(["kept", "new"]);
  expect(names("after", "HERDRAPP-8")).toEqual(["kept", "new"]);
});

test("the first scene opens its tab again when Herdr refuses right after the install", async () => {
  let calls = 0;
  const w = {
    do() {
      calls++;
      if (calls === 1) throw new Error("unknown mod");
    },
    tabs: () => ["Tickets"],
    shared: () => ({ "bakers.selected": "APP-1", "bakers.myRuns": { updated: 1 } }),
    tickets: new Map([["APP-1", "plan"]]),
    wait: (probe: any, what: string) => waitFor(probe, 2000, what, 1),
  } as unknown as SceneWindow;
  await SCENES[0].show(w);
  expect(calls).toBe(2);
});
