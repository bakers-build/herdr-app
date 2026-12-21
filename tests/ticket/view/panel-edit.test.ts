import { beforeEach, expect, test } from "bun:test";
import { read, ticketPanel, resetMod } from "../../fixtures/shop";
import { click, env, find, findText, flush, key, reset, texts, tools } from "../../harness";

const writes = () => tools().filter(([t]) => !/_(read|list|search)$/.test(t));

beforeEach(() => {
  reset();
  resetMod();
});

test("a click on the title edits title and description; cmd-Enter saves both", async () => {
  const copy = await ticketPanel("SHOP-41", { bakers_ticket_update: {} });
  click(find(copy.render(), "title"));
  const ed = copy.inner.doc.editor;
  expect(ed.inputs.input("title").value()).toBe("Checkout fails with an empty cart");
  expect(ed.inputs.input("description").value()).toContain("**Acceptance**");
  expect(findText(copy.render(), "cmd-Enter saves, Esc cancels")).toBeDefined();
  ed.inputs.input("title").type("Checkout fails on an empty cart");
  env.calls.length = 0;
  key(copy.render(), "cmd-enter");
  await flush();
  expect(writes()).toEqual([
    [
      "bakers_ticket_update",
      {
        ticket: "SHOP-41",
        title: "Checkout fails on an empty cart",
        description: read.u41.description,
      },
    ],
  ]);
  expect(copy.inner.doc.editor).toBe(null);
});

test("Esc cancels the edit without a write", async () => {
  const copy = await ticketPanel("SHOP-41", { bakers_ticket_update: {} });
  click(find(copy.render(), "title"));
  expect(copy.inner.doc.editor).not.toBe(null);
  env.calls.length = 0;
  key(copy.render(), "escape");
  expect(copy.inner.doc.editor).toBe(null);
  expect(writes()).toEqual([]);
});

test("saving warns once when the ticket changed since editing began", async () => {
  const copy = await ticketPanel("SHOP-41", { bakers_ticket_update: {} });
  click(find(copy.render(), "title"));
  const before = read.u41.description;
  read.u41.description = "Someone else rewrote this.";
  try {
    copy.inner.doc.editor.inputs.input("description").type("Mine");
    env.calls.length = 0;
    key(copy.render(), "cmd-enter");
    await flush();
    expect(writes()).toEqual([]);
    expect(
      findText(
        copy.render(),
        "SHOP-41 changed since you started editing. cmd-Enter again saves over it.",
      ),
    ).toBeDefined();
    key(copy.render(), "cmd-enter");
    await flush();
    expect(writes()).toEqual([
      [
        "bakers_ticket_update",
        { ticket: "SHOP-41", title: "Checkout fails with an empty cart", description: "Mine" },
      ],
    ]);
  } finally {
    read.u41.description = before;
  }
});

const opened = () =>
  env.calls.filter((c) => c.fn === "openOverlay").map((c: any) => c.args[0].props);

test("AC8: E and the header Edit open the Edit... dialog, as the web's e does", async () => {
  const copy = await ticketPanel("SHOP-41", {});
  env.calls.length = 0;
  key(copy.render(), "e");
  expect(copy.inner.doc.editor).toBe(null);
  expect(opened()).toEqual([{ view: "dialog", form: "edit", ticket: "SHOP-41" }]);
  env.calls.length = 0;
  click(find(copy.render(), "edit"));
  expect(opened()).toEqual([{ view: "dialog", form: "edit", ticket: "SHOP-41" }]);
  expect(writes()).toEqual([]);
});

test("AC8: on a closed ticket the header Edit... is disabled with the reason and E opens nothing", async () => {
  const copy = await ticketPanel("SHOP-49", {});
  const button = find(copy.render(), "edit");
  expect(texts(button)).toEqual(["Edit..."]);
  expect(button.calls.disabled).toEqual([true]);
  expect(button.calls.tooltip).toEqual(["A closed ticket cannot be changed any more."]);
  env.calls.length = 0;
  key(copy.render(), "e");
  expect(opened()).toEqual([]);
});

test("AC8: X asks to cancel the ticket, F to freeze it, Y copies its identifier", async () => {
  const copy = await ticketPanel("SHOP-41", {});
  env.calls.length = 0;
  key(copy.render(), "x");
  expect(opened()).toEqual([
    { view: "dialog", form: "state", ticket: "SHOP-41", from: "working", to: "cancelled" },
  ]);
  env.calls.length = 0;
  key(copy.render(), "f");
  expect(opened()[0].form).toMatch(/^(un)?freeze$/);
  env.calls.length = 0;
  key(copy.render(), "y");
  expect(env.calls.filter((c) => c.fn === "clipboard").map((c) => c.args[0])).toEqual(["SHOP-41"]);
  expect(writes()).toEqual([]);
});
