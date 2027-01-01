// The tree's filter dropdown with the mouse, in the run's own window with the mod as it is shipped:
// layout.e2e.test.ts measures places with code of its own, which has views drawn anew that would
// stand still without it. So the places here are counted from the one the tree told. Runs only from
// tests/e2e/run.ts.
import { beforeAll, describe, expect, test } from "bun:test";
import { herdrCli, readShared, waitFor, xdotool } from "./herdr";

const HOME = process.env.BAKERS_E2E_HOME ?? "";
const PID = process.env.BAKERS_E2E_PID ?? "";
const ON = Boolean(HOME) && Boolean(Bun.which("xdotool"));

const click = (x: number, y: number) => xdotool("mousemove", x, y, "click", 1);
const dropdown = () =>
  (herdrCli(process.env.HERDR_APP ?? "", process.env, "status").json?.overlays ?? []).includes(
    "bakers",
  );
const filter = () => (readShared(HOME)["bakers.filter"] ?? {}) as Record<string, unknown>;
const until = (what: string, ok: () => boolean) =>
  waitFor(async () => (ok() ? true : null), 5000, what, 100);

/** The left edge of the dropdown, and the line below the button it opens from, as the tree told them. */
const place = () => {
  const at = readShared(HOME)["bakers.filterAt"] as { x: number; y: number } | undefined;
  if (!at) throw new Error("the tree told no place for its filter");
  return at;
};
/** The middle of a row of the dropdown, 26 px high: 17 px below its edge the first. */
const row = (i: number) => place().y + 17 + 26 * i;
const KINDS = ["state", "label", "type", "mine", "myRuns", "project"];

/** Opens the dropdown and presses the row `first` there, then the one `second`, `down` px lower. */
async function choose(first: number, second?: number, down = 0) {
  // the tree tells its button's place with every move; the button is wider while a filter is on
  xdotool("mousemove", 200, 300 + first);
  await Bun.sleep(500);
  await until("the button's place", () => Boolean(readShared(HOME)["bakers.filterAt"]));
  click(place().x + 20, place().y - 18); // the button, 28 px high and 4 px above it
  await until("the dropdown", dropdown);
  await Bun.sleep(900); // it has the keyboard
  click(place().x + 60, row(first));
  if (second !== undefined) {
    await Bun.sleep(500);
    expect(dropdown()).toBe(true); // a kind leads on
    click(place().x + 60, row(second) + down);
  }
  await until("the dropdown to close", () => !dropdown());
}

describe.skipIf(!ON)("the tree's filter with the mouse, in the mod as shipped", () => {
  beforeAll(async () => {
    const id = await waitFor(
      async () => xdotool("search", "--onlyvisible", "--pid", PID).split("\n").pop() || null,
      20_000,
      "the window",
    );
    xdotool("windowmove", id, 0, 0, "windowraise", id);
    xdotool("windowfocus", id);
    await waitFor(
      async () => (readShared(HOME)["bakers.myRuns"] ? true : null),
      60_000,
      "the tickets",
    );
    await Bun.sleep(1500);
  }, 90_000);

  test.each(KINDS)(
    "a click on %s shows its values, and one on a value sets it",
    async (kind) => {
      const searched = ["label", "type", "project"].includes(kind);
      // State: the third value, Plan; Mine and My runs their only one; the others the first below the search
      await choose(KINDS.indexOf(kind), kind === "state" ? 3 : 1, searched ? 32 : 0);
      await until(`the ${kind}`, () =>
        kind === "state" ? filter().state === "plan" : Boolean(filter()[kind]),
      );
      await choose(KINDS.length); // Clear
      await until("the filter to go", () =>
        kind === "state" ? filter().state === "open" : !filter()[kind],
      );
    },
    30_000,
  );
});
