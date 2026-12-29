// The Tickets list beside the open right panel in the real Herdr window, in real pixels: the unit
// tests see only the layout's weights. A copy of the mod opens the list in a tab and shares the
// width Herdr gives it and its / field; with the panel hidden the list has the whole work area.
// Runs only from tests/e2e/run.ts, where xdotool is installed.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { cpSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { herdrCli, readShared, tabNames, waitFor } from "./herdr";

const HOME = process.env.BAKERS_E2E_HOME ?? "";
const BIN = process.env.HERDR_APP ?? "herdr-app";
const MOD = "panel-split";
const DIR = join(HOME, "mods", MOD);

const MAIN = `import { View } from "gpui-kit";
import { v_flex } from "gpui-base";
import { setShared } from "herdr";
import Bakers from "./bakers.js";
export default class PanelSplit extends View {
  init(p, cx) { this.inner = new Bakers(); this.inner.init(p, cx); }
  render(cx) {
    return v_flex()
      .id("panel-split")
      .size_full()
      .on_size_change((s) => setShared("${MOD}.list", s.width))
      .child(this.inner.render(cx));
  }
  async close(cx) { await this.inner.close(cx); }
}
`;

function xdotool(...args: (string | number)[]): string {
  const r = Bun.spawnSync(["xdotool", ...args.map(String)], { stderr: "pipe" });
  if (r.exitCode !== 0) throw new Error(`xdotool ${args.join(" ")}: ${r.stderr}`);
  return r.stdout.toString().trim();
}

function run(command: string, args: object) {
  const r = herdrCli(BIN, process.env, "do", command, JSON.stringify(args));
  if (r.code !== 0) throw new Error(`herdr-app do ${command}: ${r.text}`);
}

const status = () => herdrCli(BIN, process.env, "status").json;
const width = (what: "list" | "field") => Number(readShared(HOME)[`${MOD}.${what}`] ?? 0);

/** The window's size as X tells it. */
function windowSize(window: string): { width: number; height: number } {
  const geometry = xdotool("getwindowgeometry", "--shell", window);
  const num = (key: string) => Number(new RegExp(`^${key}=(\\d+)`, "m").exec(geometry)?.[1]);
  return { width: num("WIDTH"), height: num("HEIGHT") };
}

/** Waits until the widths have stood still for 1.5 s, the time a layout change takes to draw. */
async function settled() {
  let seen = "";
  let since = Date.now();
  await waitFor(
    async () => {
      const now = `${width("list")}/${width("field")}`;
      if (now !== seen) {
        seen = now;
        since = Date.now();
      }
      return width("list") > 0 && Date.now() - since >= 1500 ? true : null;
    },
    15_000,
    "the list's width to stand still",
    100,
  );
}

describe.skipIf(!HOME || !Bun.which("xdotool"))("the list beside the open panel", () => {
  let window = "";
  let before = { width: 0, height: 0 };
  let tabBefore = "";
  let tab = "";

  async function resize(w: number, h: number) {
    xdotool("windowsize", window, w, h);
    await waitFor(
      async () => (windowSize(window).width === w ? true : null),
      5000,
      `a window ${w} px wide`,
      100,
    );
  }

  /** The list's width with the panel hidden (the whole work area) and shown. */
  async function measure(w: number) {
    await resize(w, 900);
    run("layout.hide", { id: "panel" });
    await settled();
    const whole = width("list");
    run("layout.show", { id: "panel" });
    await settled();
    const m = { window: w, whole, list: width("list"), field: width("field") };
    // The job log keeps the numbers.
    process.stdout.write(`panel-split: ${JSON.stringify(m)}\n`);
    return m;
  }

  beforeAll(async () => {
    cpSync(join(import.meta.dir, "../../mods/bakers"), DIR, { recursive: true });
    renameSync(join(DIR, "main.js"), join(DIR, "bakers.js"));
    writeFileSync(join(DIR, "main.js"), MAIN);
    const list = join(DIR, "ticket", "view", "list.js");
    const parts = readFileSync(list, "utf8").split('.id("filter")');
    if (parts.length !== 2) throw new Error('list.js: expected .id("filter") exactly once');
    const share = `.on_size_change((s) => setShared("${MOD}.field", s.width))`;
    writeFileSync(list, parts.join(`.id("filter")${share}`));
    await Bun.sleep(3000); // Herdr finds the new mod folder
    window = xdotool("search", "--onlyvisible", "--name", ".*").split("\n").pop() ?? "";
    before = windowSize(window);
    tabBefore = status()?.tab ?? "";
    run("tab.new", { mod: MOD, props: { view: "ticket.list" }, name: MOD });
    await waitFor(
      async () =>
        tabNames(herdrCli(BIN, process.env, "ls").json).includes(MOD) && width("field") > 0
          ? true
          : null,
      30_000,
      "the list's widths in shared.json",
    );
    tab = status()?.tab ?? "";
  });

  // The app tests before this leave the panel shown, as measure() does.
  afterAll(() => {
    if (before.width) xdotool("windowsize", window, before.width, before.height);
    if (tab && tab !== tabBefore) run("tab.close", { id: tab });
    if (tabBefore) run("tab.select", { id: tabBefore });
    rmSync(DIR, { recursive: true, force: true });
  });

  test("the open panel leaves the list 30 % of the work area", async () => {
    const m = await measure(1440);
    expect(m.list / m.whole).toBeGreaterThan(0.28);
    expect(m.list / m.whole).toBeLessThan(0.32);
  });

  test("the ratio holds in a wider window", async () => {
    const m = await measure(1800);
    expect(m.list / m.whole).toBeGreaterThan(0.28);
    expect(m.list / m.whole).toBeLessThan(0.32);
  });

  test("at 1440 px the list's header fits", async () => {
    const m = await measure(1440);
    // 220 px as drawn; less only where the buttons beside it need the room.
    expect(m.field).toBeGreaterThanOrEqual(180);
    expect(m.field).toBeLessThanOrEqual(220);
  });
});
