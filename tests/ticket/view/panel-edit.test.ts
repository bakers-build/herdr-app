import { beforeEach, expect, test } from "bun:test";
import { ticketPanel, resetMod } from "../../fixtures/shop";
import { env, key, reset, tools } from "../../harness";

const writes = () => tools().filter(([t]) => !/_(read|list|search)$/.test(t));

beforeEach(() => {
  reset();
  resetMod();
});

const opened = () =>
  env.calls.filter((c) => c.fn === "openOverlay").map((c: any) => c.args[0].props);

test("AC8: E opens the Edit... dialog, as the web's e does", async () => {
  const copy = await ticketPanel("SHOP-41", {});
  env.calls.length = 0;
  key(copy.render(), "e");
  expect(opened()).toEqual([{ view: "dialog", form: "edit", ticket: "SHOP-41" }]);
  expect(writes()).toEqual([]);
});

test("on a done ticket E opens the dialog too, for its estimate", async () => {
  const copy = await ticketPanel("SHOP-49", {});
  env.calls.length = 0;
  key(copy.render(), "e");
  expect(opened()).toEqual([{ view: "dialog", form: "edit", ticket: "SHOP-49" }]);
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
