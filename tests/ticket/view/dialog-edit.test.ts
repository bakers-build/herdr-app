// The Edit... dialog (the web edit form's fields the panel can write: Estimate, Parent, Type,
// Recipe) and the Restart runs... dialog (HERDRAPP-50 AC8).
import { beforeEach, expect, test } from "bun:test";
import { activeSpace, backend, list, read, resetMod } from "../../fixtures/shop";
import {
  click,
  env,
  find,
  findText,
  flush,
  key,
  load,
  mount,
  reset,
  texts,
  tools,
} from "../../harness";

const writes = () => tools().filter(([t]) => !/_(read|list|search)$/.test(t));
const writeTools = {
  bakers_ticket_update: {},
  bakers_ticket_classify: {},
  bakers_ticket_restart: { restarted: ["SHOP-41"] },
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
const edit = (extra: Record<string, unknown> = {}) =>
  open({ view: "dialog", form: "edit", ticket: "SHOP-41" }, extra);
const save = async (copy: any) => {
  click(find(copy.render(), "primary"));
  await flush();
};

test("Edit... opens with the ticket's estimate, parent, type and recipe, in the placement's order", async () => {
  const { PANEL_PLACEMENT } = await import("../../../mods/bakers/ticket/placement.js");
  const { ticketEditFields } = await import("../../../mods/bakers/ticket/form/edit.js");
  expect(ticketEditFields.map((f: any) => f.label)).toEqual(PANEL_PLACEMENT.edit);
  const copy = await edit();
  const root = copy.render();
  expect(findText(root, "Edit SHOP-41")).toBeDefined();
  expect(copy.inner.inputs.input("estimate").value()).toBe("8h");
  expect(copy.inner.inputs.input("parent").value()).toBe("");
  expect(texts(find(root, "type-select"))).toEqual(["bug"]);
  expect(texts(find(root, "recipe-select"))).toEqual(["matt"]);
});

test("Edit... on a done ticket has only the estimate, which the server still takes", async () => {
  const copy = await open({ view: "dialog", form: "edit", ticket: "SHOP-49" });
  const root = copy.render();
  expect(copy.inner.inputs.input("parent")).toBeUndefined();
  expect(find(root, "type-select")).toBeUndefined();
  copy.inner.inputs.input("estimate").type("2h");
  await save(copy);
  expect(writes()).toEqual([["bakers_ticket_update", { ticket: "SHOP-49", time_estimate: 7200 }]]);
});

test("Edit... on a ticket closed in another state says it cannot be changed", async () => {
  const tickets = list.map((t: any) => (t.id === "u41" ? { ...t, closed: true } : t));
  const copy = await edit({ jsonapi: { tickets } });
  expect(texts(copy.render()).join(" ")).toContain("A closed ticket cannot be changed any more.");
  expect(writes()).toEqual([]);
});

test("Edit... writes only what changed: the estimate in seconds and the type", async () => {
  const copy = await edit();
  copy.inner.inputs.input("estimate").type("6h 30m");
  click(find(copy.render(), "type-select"));
  click(find(copy.render(), "type-feature"));
  await save(copy);
  expect(writes()).toEqual([
    ["bakers_ticket_update", { ticket: "SHOP-41", time_estimate: 23400 }],
    ["bakers_ticket_classify", { ticket: "SHOP-41", type: "feature" }],
  ]);
  expect(closed()).toBe(true);
});

test("Edit... sets and clears the parent, and an empty estimate clears it", async () => {
  let copy = await edit();
  copy.inner.inputs.input("parent").type(" shop-7 ");
  copy.inner.inputs.input("estimate").type("");
  await save(copy);
  expect(writes()).toEqual([
    ["bakers_ticket_update", { ticket: "SHOP-41", time_estimate: 0, parent: "SHOP-7" }],
  ]);
  reset();
  resetMod();
  const before = read.u41.parent;
  read.u41.parent = { identifier: "SHOP-7" };
  try {
    copy = await edit();
    expect(copy.inner.inputs.input("parent").value()).toBe("SHOP-7");
    copy.inner.inputs.input("parent").type("");
    await save(copy);
    expect(writes()).toEqual([["bakers_ticket_update", { ticket: "SHOP-41", parent: "" }]]);
  } finally {
    read.u41.parent = before;
  }
});

test("Edit... refuses an unreadable estimate and an unchanged form, writing nothing", async () => {
  const copy = await edit();
  await save(copy);
  expect(findText(copy.render(), "Nothing changed.")).toBeDefined();
  copy.inner.inputs.input("estimate").type("soon");
  await save(copy);
  expect(findText(copy.render(), "Write the estimate like 8h, 45m or 6h 30m.")).toBeDefined();
  expect(writes()).toEqual([]);
  expect(closed()).toBe(false);
});

test("Esc closes Edit... and writes nothing", async () => {
  const copy = await edit();
  copy.inner.inputs.input("estimate").type("2h");
  key(copy.render(), "escape");
  await flush();
  expect(writes()).toEqual([]);
  expect(closed()).toBe(true);
});

test("Restart runs... asks first, then restarts with the reason", async () => {
  const copy = await open({ view: "dialog", form: "restart", ticket: "SHOP-41" });
  const root = copy.render();
  expect(findText(root, "Restart the runs of SHOP-41?")).toBeDefined();
  expect(texts(root).join(" ")).toContain("the runner then starts one fresh run");
  expect(writes()).toEqual([]);
  copy.inner.inputs.input("reason").type("Stuck on the build");
  click(find(copy.render(), "primary"));
  await flush();
  expect(writes()).toEqual([
    ["bakers_ticket_restart", { tickets: ["SHOP-41"], reason: "Stuck on the build" }],
  ]);
  expect(closed()).toBe(true);
});

test("Restart runs... without a reason says it came from Herdr; a refusal keeps the dialog", async () => {
  let copy = await open({ view: "dialog", form: "restart", ticket: "SHOP-41" });
  click(find(copy.render(), "primary"));
  await flush();
  expect(writes()).toEqual([
    ["bakers_ticket_restart", { tickets: ["SHOP-41"], reason: "Restarted from Herdr" }],
  ]);
  reset();
  resetMod();
  copy = await open(
    { view: "dialog", form: "restart", ticket: "SHOP-41" },
    { bakers_ticket_restart: new Error("unknown tool 'bakers_ticket_restart'") },
  );
  click(find(copy.render(), "primary"));
  await flush();
  expect(closed()).toBe(false);
  expect(texts(find(copy.render(), "form-message"))[0]).toStartWith("Not restarted:");
});

test("F3: an estimate below a minute opens empty, so Save is not blocked by an unreadable text", async () => {
  const { ticketEditDef } = await import("../../../mods/bakers/ticket/form/edit.js");
  const def = ticketEditDef({ ticket: "SHOP-41" }, { time_estimate: 20, type: "bug" });
  expect(def.fields.find((f: any) => f.name === "estimate")?.value).toBe("");
});

test("with a list open Enter takes its row and the dialog stays; Esc closes the dialog, as Herdr does", async () => {
  const copy = await edit();
  click(find(copy.render(), "type-select"));
  expect(copy.inner.handle.focused).toBe(true); // a text field would keep Up and Down
  key(copy.render(), "down");
  key(copy.render(), "enter");
  expect(texts(find(copy.render(), "type-select"))).toEqual(["chore"]);
  click(find(copy.render(), "type-select"));
  expect(closed()).toBe(false);
  key(copy.render(), "escape");
  expect(closed()).toBe(true);
});
