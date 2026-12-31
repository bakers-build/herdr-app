// The key command that shows one ticket.
import { beforeEach, expect, test } from "bun:test";
import { activeSpace, backend, resetMod } from "../fixtures/shop";
import { env, flush, load, mount, reset, runs } from "../harness";

beforeEach(() => {
  reset();
  resetMod();
});

test("the command open:<id> shows that ticket in the middle and focuses no terminal", async () => {
  activeSpace();
  backend();
  env.commands.push("open:SHOP-41");
  const Bakers = await load("bakers/main.js");
  mount(Bakers, { view: "shell.status" });
  await flush();
  expect(env.shared["bakers.selected"]).toBe("SHOP-41");
  expect(runs()).toContainEqual(["layout.select", { stack: "center", child: "detail-ticket" }]);
  expect(runs().some((r) => r[0] === "tab.new")).toBe(false);
  expect(runs().some((r) => String(r[0]).startsWith("pane.focus"))).toBe(false);
});
