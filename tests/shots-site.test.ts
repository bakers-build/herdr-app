import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { renderSite, shotsDir, ticketOf, UI_PATHS } from "../scripts/shots/site.js";

const BEFORE = "b".repeat(40);
const AFTER = "a".repeat(40);
const manifest = (scenes: object[] = []) => ({
  ticket: "HERDRAPP-63",
  before: BEFORE,
  after: AFTER,
  taken: "2026-12-30T10:20:30.000Z",
  width: 1440,
  height: 900,
  scenes: [
    { name: "tickets", title: "Tickets", before: "tickets-before.png", after: "tickets-after.png" },
    ...scenes,
  ] as any[],
});

describe("the ticket of a branch", () => {
  test("comes from its name", () => {
    expect(ticketOf("feat/herdrapp-63-real-screensh")).toBe("HERDRAPP-63");
  });

  test("is missing in a branch without one", () => {
    expect(() => ticketOf("next")).toThrow("no ticket in branch next");
  });

  test("names the folder of its shots", () => {
    expect(shotsDir("/repo", "HERDRAPP-63")).toBe(
      join("/repo", "assets-ai", "HERDRAPP-63", "shots"),
    );
  });
});

test("the UI paths are the mod, its installer and the Herdr pin", () => {
  expect(UI_PATHS).toEqual([
    "mods",
    "scripts/install.ts",
    "scripts/layout.js",
    "types/herdr-version.json",
  ]);
});

describe("the page", () => {
  test("names the ticket, both commits, the time and the window size", () => {
    const page = renderSite(manifest());
    for (const text of ["HERDRAPP-63", BEFORE, AFTER, "2026-12-30 10:20:30 UTC", "1440 x 900"])
      expect(page).toContain(text);
  });

  test("shows each view before and after, large on a click", () => {
    const page = renderSite(manifest());
    for (const side of ["before", "after"]) {
      expect(page).toContain(`<a href="tickets-${side}.png">`);
      expect(page).toContain(`<img src="tickets-${side}.png"`);
    }
  });

  test("says when a view exists on one side only", () => {
    const added = renderSite(
      manifest([{ name: "new", title: "New", before: null, after: "new-after.png" }]),
    );
    expect(added).toContain("This view does not exist before the change.");
    expect(added).not.toContain("This view does not exist after the change.");
    const removed = renderSite(
      manifest([{ name: "old", title: "Old", before: "old-before.png", after: null }]),
    );
    expect(removed).toContain("This view does not exist after the change.");
  });

  test("escapes titles", () => {
    const page = renderSite(
      manifest([{ name: "x", title: "<b>x</b>", before: null, after: "x-after.png" }]),
    );
    expect(page).toContain("&lt;b&gt;x&lt;/b&gt;");
    expect(page).not.toContain("<b>x</b>");
  });

  test("has no script and no outside resource", () => {
    expect(renderSite(manifest())).not.toMatch(/<script|https?:\/\//);
  });
});
