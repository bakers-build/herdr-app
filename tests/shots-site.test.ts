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
    {
      name: "tickets",
      title: "Tickets",
      before: "tickets-before.png",
      after: "tickets-after.png",
      changed: false,
    },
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

  const drawn = (name: string, cut: object | null) => ({
    name,
    title: name,
    board: `${name}-board.png`,
    cut,
    before: null,
    after: `${name}-after.png`,
    changed: true,
  });

  test("shows a board and the window side by side, above before and after, in each mode", () => {
    const page = renderSite(manifest([drawn("run", null), drawn("run-dark", null)]));
    for (const name of ["run", "run-dark"]) {
      const section = page.split("<section>").find((s) => s.includes(`${name}-board.png`)) ?? "";
      const [board, window, before] = section.split("<figure>").slice(1);
      expect(board).toContain("<figcaption>Board</figcaption>");
      expect(board).toContain(`<img src="${name}-board.png"`);
      expect(window).toContain("<figcaption>Window</figcaption>");
      expect(window).toContain(`<img src="${name}-after.png"`);
      expect(before).toContain("<figcaption>Before</figcaption>");
    }
    expect(renderSite(manifest())).not.toContain("<figcaption>Board</figcaption>");
  });

  test("shows only the board's part of the window beside the board of an overlay", () => {
    const cut = { x: 490, y: 279, width: 460, height: 342 };
    const page = renderSite(manifest([drawn("new", cut)]));
    expect(page).toContain('<svg class="cut" viewBox="490 279 460 342" width="460" height="342"');
    expect(page).toContain('<image href="new-after.png" width="1440" height="900"/>');
    expect(page).toContain('<img src="new-board.png" width="460" height="342"');
  });

  test("says when a view exists on one side only", () => {
    const added = renderSite(
      manifest([
        { name: "new", title: "New", before: null, after: "new-after.png", changed: true },
      ]),
    );
    expect(added).toContain("This view does not exist before the change.");
    expect(added).not.toContain("This view does not exist after the change.");
    const removed = renderSite(
      manifest([
        { name: "old", title: "Old", before: "old-before.png", after: null, changed: true },
      ]),
    );
    expect(removed).toContain("This view does not exist after the change.");
  });

  const ticket = (changed: boolean) => ({
    name: "ticket",
    title: "An open ticket",
    before: "ticket-before.png",
    after: "ticket-after.png",
    changed,
  });

  test("puts the changed views first and marks them, the others folded below", () => {
    const page = renderSite(manifest([ticket(true)]));
    const [shown, folded] = page.split("<details>");
    expect(shown).toContain('An open ticket <span class="mark">Changed</span>');
    expect(shown).not.toContain("tickets-after.png");
    expect(folded).toContain("<summary>Unchanged: Tickets</summary>");
    expect(folded).toContain("tickets-after.png");
    expect(folded).not.toContain('class="mark"');
  });

  test("marks a view of one side as new or removed", () => {
    const one = { name: "x", title: "X", changed: true };
    expect(renderSite(manifest([{ ...one, before: null, after: "x-after.png" }]))).toContain(
      'X <span class="mark">New</span>',
    );
    expect(renderSite(manifest([{ ...one, before: "x-before.png", after: null }]))).toContain(
      'X <span class="mark">Removed</span>',
    );
  });

  test("says when no view changed, and folds nothing when all did", () => {
    expect(renderSite(manifest())).toContain("No view changed.");
    const all = { ...manifest(), scenes: [ticket(true)] };
    expect(renderSite(all)).not.toContain("<details>");
    expect(renderSite(all)).not.toContain("No view changed.");
  });

  test("escapes titles", () => {
    const page = renderSite(
      manifest([
        { name: "x", title: "<b>x</b>", before: null, after: "x-after.png", changed: true },
        { ...ticket(false), title: "<i>y</i>" },
      ]),
    );
    expect(page).toContain("&lt;b&gt;x&lt;/b&gt;");
    expect(page).not.toContain("<b>x</b>");
    expect(page).not.toContain("<i>y</i>");
  });

  test("has no script and no outside resource", () => {
    expect(renderSite(manifest())).not.toMatch(/<script|https?:\/\//);
  });
});
