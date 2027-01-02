import { expect, test } from "bun:test";
import { waitFor } from "./e2e/herdr";
import { BOARDS, boardOf } from "./shots/boards";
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

test("the scene every side begins with opens the project and the ticket, again when Herdr refuses right after the install", async () => {
  let calls = 0;
  const w = {
    do() {
      calls++;
      if (calls === 1) throw new Error("unknown mod");
    },
    terminal() {},
    project: "p1",
    shared: () => ({
      "bakers.project": "p1",
      "bakers.detail": "project",
      "bakers.panelTicket": { id: "SHOP-41" },
      "bakers.myRuns": { updated: 1 },
    }),
    wait: (probe: any, what: string) => waitFor(probe, 2000, what, 1),
  } as unknown as SceneWindow;
  await SCENES.find((s) => s.name === "ticket")?.show(w);
  expect(calls).toBe(3);
}, 10_000);

test("every screen of the boards has one scene", () => {
  expect(BOARDS).toHaveLength(24);
  expect(SCENES.flatMap((s) => s.board ?? []).sort()).toEqual([...BOARDS].sort());
});

test("a board of the whole window is not cut, one of an overlay is around it", () => {
  const window = { width: 1440, height: 900 };
  expect(boardOf("SHOP-41-run", false).cut(window)).toBeNull();
  const create = boardOf("dialog-create", true);
  expect(create.cut(window)).toEqual({ x: 490, y: 279, width: 460, height: 342 });
  expect(create.cut(window, { x: 1, y: 2 })).toEqual({ x: 1, y: 2, width: 460, height: 342 });
});
