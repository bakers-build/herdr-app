// A project's row in the tree: its tile's letters and its badge.
import { expect, test } from "bun:test";

const { initials, projectRow }: any = await import("../../mods/bakers/project/presenter/tile.js");

test("the tile holds two letters of the project's name", () => {
  for (const [name, letters] of [
    ["acme-api", "AA"],
    ["customer-portal-frontend", "CP"],
    ["Shop", "SH"],
    ["Herdr App", "HA"],
    ["x", "X"],
    ["übersicht_neu", "ÜN"],
    ["  ", ""],
  ])
    expect(initials(name)).toBe(letters);
});

test("the badge has the open tickets and, when there are, those with a run; none at 0", () => {
  expect(projectRow({ name: "acme-shop", open: 6, running: 2 })).toEqual({
    initials: "AS",
    badge: { open: "6", running: "2", title: "6 open tickets, 2 active runs" },
  });
  expect(projectRow({ name: "acme-api", open: 1, running: 0 }).badge).toEqual({
    open: "1",
    running: null,
    title: "1 open ticket",
  });
  expect(projectRow({ name: "a", open: 1, running: 1 }).badge.title).toBe(
    "1 open ticket, 1 active run",
  );
  expect(projectRow({ name: "a", open: 0, running: 0 }).badge).toBe(null);
});
