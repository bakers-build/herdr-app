// ticket/presenter/fresh: what the row below the tree says.
import { expect, test } from "bun:test";
import "../harness";

const { freshness }: any = await import("../../mods/bakers/ticket/presenter/fresh.js");

test("Refresh with its age, and Refreshing… while it reads", () => {
  expect(freshness({ busy: false, at: 0, now: 300_000 })).toEqual({
    label: "Refresh",
    age: "updated 5m ago",
    disabled: false,
  });
  expect(freshness({ busy: true, at: 0, now: 300_000 })).toEqual({
    label: "Refreshing…",
    age: "updated 5m ago",
    disabled: true,
  });
});

test("no age before the first success", () => {
  expect(freshness({ busy: false, at: null, now: 1 }).age).toBeNull();
});
