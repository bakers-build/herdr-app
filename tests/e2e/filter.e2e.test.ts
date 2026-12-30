// The tree's filter dropdown with the mouse, in the run's own window with the mod as it is shipped:
// layout.e2e.test.ts measures places with code of its own, which has views drawn anew that would
// stand still without it. So the places here are fixed ones, as in the shots. Runs only from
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

/** The rows of the dropdown, 31 px high, which opens at the press on the button Filter. */
const row = (i: number) => 118 + 31 * i;
const KINDS = ["state", "label", "type", "mine", "project"];

/** Opens the dropdown and presses the row there, then the one `below` the back row. */
async function choose(first: number, y?: number) {
  click(125, 98);
  await until("the dropdown", dropdown);
  await Bun.sleep(900); // it has the keyboard
  click(160, first);
  if (y !== undefined) {
    await Bun.sleep(500);
    expect(dropdown()).toBe(true); // a kind leads on
    click(160, y);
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
      // State: the third value, Plan; Mine its only one; the others the first below the search
      await choose(
        row(KINDS.indexOf(kind)),
        kind === "state" ? row(3) : row(1) + (searched ? 32 : 0),
      );
      await until(`the ${kind}`, () =>
        kind === "state" ? filter().state === "plan" : Boolean(filter()[kind]),
      );
      await choose(row(KINDS.length)); // Clear
      await until("the filter to go", () =>
        kind === "state" ? filter().state === "open" : !filter()[kind],
      );
    },
    30_000,
  );
});
