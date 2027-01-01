import { expect, test } from "bun:test";
import { WEB_PLACEMENT } from "../fixtures/web-placement";

const { PANEL_PLACEMENT, placementDrift, deviationIds, slug }: any = await import(
  "../../mods/bakers/ticket/placement.js"
);
const README = await Bun.file(new URL("../../README.md", import.meta.url)).text();

test("the panel differs from the web ticket page only by the README's Terminal deviations", () => {
  expect(placementDrift(WEB_PLACEMENT, PANEL_PLACEMENT, deviationIds(README))).toEqual([]);
});

test("a slug is lowercase, runs of other characters become one dash, trimmed", () => {
  expect(slug("Acceptance criteria")).toBe("acceptance-criteria");
  expect(slug("TICKET_OVERVIEW_SIDEBAR")).toBe("ticket-overview-sidebar");
  expect(slug(" Agent and runner! ")).toBe("agent-and-runner");
});

test("an item on one side only is reported unless the README names it", () => {
  const web = { canvas: ["Description", "Runs"] };
  const panel = { canvas: ["Description", "Runs", "Comments"], below: ["Live run"] };
  expect(placementDrift(web, panel, [])).toEqual(["canvas:comments", "below:live-run"]);
  expect(placementDrift(web, panel, ["canvas:comments", "below:live-run"])).toEqual([]);
  expect(
    placementDrift({ canvas: ["Description", "Billing"] }, { canvas: ["Description"] }, []),
  ).toEqual(["canvas:billing"]);
});

test("shared items in another order are reported unless the README names it", () => {
  const web = { canvas: ["Description", "Runs"] };
  const panel = { canvas: ["Runs", "Description"] };
  expect(placementDrift(web, panel, [])).toEqual(["canvas:order"]);
  expect(placementDrift(web, panel, ["canvas:order"])).toEqual([]);
});

test("a panel-only item before the last shared item is interleaved unless the README names it", () => {
  const web = { canvas: ["Description", "Runs"] };
  const panel = { canvas: ["Description", "Comments", "Runs"] };
  expect(placementDrift(web, panel, ["canvas:comments"])).toEqual(["canvas:interleaved"]);
  expect(placementDrift(web, panel, ["canvas:comments", "canvas:interleaved"])).toEqual([]);
});

test("a README line that is no longer a difference is stale", () => {
  const same = { canvas: ["Description"] };
  expect(placementDrift(same, same, ["canvas:description"])).toEqual(["stale canvas:description"]);
});

test("deviation ids are the backticked ids of the list under ## Terminal deviations", () => {
  const md = [
    "## Keys",
    "- `canvas:nope` — not this section",
    "## Terminal deviations",
    "Prose with `canvas:prose` in it.",
    "",
    "- `canvas:comments` — the web has no comments zone",
    "- `below:live-run` — the run below the panel",
    "## Next",
    "- `canvas:later` — not this one",
  ].join("\n");
  expect(deviationIds(md)).toEqual(["canvas:comments", "below:live-run"]);
});
