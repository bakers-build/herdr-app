// A project's row in the tree: its tile's letters and its badge.
import { expect, test } from "bun:test";

const { dotText, initials, projectRow }: any = await import(
  "../../mods/bakers/project/presenter/tile.js"
);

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

test("the dot that is on keeps its 0", () => {
  expect(projectRow({ name: "a", open: 1, running: 0 }).badge.running).toBe("0");
  expect(projectRow({ name: "a", open: 0, running: 0 }).badge).toMatchObject({ running: "0" });
});

test("what a click on the dot does, in words", () => {
  expect(dotText({ running: 2, mine: false })).toBe(
    "Show only the 2 tickets with your active runs",
  );
  expect(dotText({ running: 1, mine: false })).toBe("Show only the ticket with your active run");
  expect(dotText({ running: 0, mine: true })).toBe("Show all tickets");
});

test("the badge has the open tickets and, when there are, those with a run; none at 0", () => {
  expect(projectRow({ name: "acme-shop", open: 6, running: 2 })).toEqual({
    initials: "AS",
    badge: { open: "6", running: "2", title: "6 open tickets, 2 active runs" },
  });
  expect(projectRow({ name: "acme-api", open: 1, running: null }).badge).toEqual({
    open: "1",
    running: null,
    title: "1 open ticket",
  });
  expect(projectRow({ name: "a", open: 1, running: 1 }).badge.title).toBe(
    "1 open ticket, 1 active run",
  );
  expect(projectRow({ name: "a", open: 0, running: null }).badge).toBe(null);
});
