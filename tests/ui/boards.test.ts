// The dialogs say what the boards say: title, pills, text, labels, values, hint and buttons, in the
// boards' order.
import { beforeEach, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { boardText, drawnText } from "../fixtures/boards";
import { activeSpace, backend, list, resetMod } from "../fixtures/shop";
import { read, thread } from "../fixtures/threads";
import { click, find, flush, load, mount, reset } from "../harness";

const MOD = join(import.meta.dir, "../../mods/bakers");

beforeEach(() => {
  reset();
  resetMod();
});

const PROJECTS = [
  { id: "p1", name: "acme-shop", key: "SHOP", workspace: { id: "w1", name: "Acme Inc" } },
];
/** The board's tickets: SHOP-41 is worked on and not frozen. */
const TICKETS = list.map((t) => ({ ...t, frozen: false, project: "p1" }));

async function dialog(form: string, props: any = {}) {
  activeSpace();
  backend({ jsonapi: { projects: PROJECTS, tickets: TICKETS } });
  const projects: any = await import("../../mods/bakers/project/state.js");
  await projects.loadChoices();
  const copy = mount(await load("bakers/main.js"), {
    view: "dialog",
    form,
    overlay: "o7",
    ...props,
  });
  await flush();
  return copy;
}

for (const [board, form, props] of [
  ["dialog-create", "create", {}],
  ["dialog-edit", "edit", { ticket: "SHOP-41" }],
  ["dialog-state", "state", { ticket: "SHOP-41", from: "working", to: "review" }],
  ["dialog-freeze", "freeze", { ticket: "SHOP-41" }],
  ["dialog-cancel", "cancel", { ticket: "SHOP-41" }],
] as const)
  test(`${board} has the board's words`, async () => {
    expect(drawnText((await dialog(form, props)).render())).toEqual(boardText(board));
  });

for (const [board, form, props] of [
  ["dialog-thread-create", "thread-create", { project: "p1" }],
  ["dialog-thread-end", "thread-end", { thread: "t1" }],
] as const)
  test(`${board} has the board's words`, async () => {
    const jsonapi = { catalog: { labels: [], types: [] } };
    await read([thread("t1", "running", { title: "Fix the build" })], { jsonapi });
    const copy = mount(await load("bakers/main.js"), {
      view: "dialog",
      form,
      overlay: "o7",
      ...props,
    });
    await flush();
    expect(drawnText(copy.render())).toEqual(boardText(board));
  });

test("dialog-edit-type: the open list of Type", async () => {
  const copy = await dialog("edit", { ticket: "SHOP-41" });
  click(find(copy.render(), "type-select"));
  expect(drawnText(copy.render())).toEqual(boardText("dialog-edit-type"));
  expect(find(copy.render(), "type-bug").calls.bg).toEqual(["selected"]);
});

test("the long texts have the board's five rows", async () => {
  const { stateNow }: any = await import("../../mods/bakers/ticket/form/confirm.js");
  const comment = stateNow({ ticket: "SHOP-41", from: "working", to: "review" }).fields[0];
  expect(comment.rows).toBe(5);
  const { inner } = await dialog("create");
  expect(inner.def.fields.find((f: any) => f.name === "description").rows).toBe(5);
});

test("the arrow of a choice is 14 px, as on the boards", async () => {
  const { nodes } = find((await dialog("create")).render(), "type-select");
  expect(nodes.at(-1).calls.size).toEqual([14]);
});

test("the other dialogs have round corners too", () => {
  for (const file of ["runner/view/spaces.js", "ticket/view/comment.js"])
    expect(readFileSync(join(MOD, file), "utf8")).toMatch(
      /\.bg\(t\.\w+\)\s+\.rounded\(radius\.sm\)/,
    );
});

test("a dialog's corners are as round as its frame", async () => {
  const root = find((await dialog("create")).render(), "confirm");
  expect(root.calls.rounded).toEqual([7]);
});

test("the logo's picture has the size it is drawn at: Herdr scales one down without smoothing", () => {
  const logo = readFileSync(join(MOD, "ui/icons/bakers.svg"), "utf8");
  const tree = readFileSync(join(MOD, "ticket/view/tree.js"), "utf8");
  const drawn = tree.match(/image\(icons\.bakers\)\.size\((\d+)\)/)?.[1];
  expect(drawn).toBeDefined();
  expect(logo).toContain(`width="${drawn}" height="${drawn}" viewBox="0 0 100 100"`);
});
