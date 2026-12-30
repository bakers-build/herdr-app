// The Tickets list beside the open right panel in the real Herdr window, in real pixels: the unit
// tests see only the layout's weights. A copy of the mod opens the list in a tab and shares the
// width Herdr gives it and its / field; with the panel hidden the list has the whole work area.
// Widths alone do not show a child that reaches past its container, so the copy also shares where
// the header's, the filter bar's and the cards' parts lie, as every pointer move reports them.
// Runs only from tests/e2e/run.ts, where xdotool is installed.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { cpSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type Box, cutOff, herdrCli, readShared, tabNames, waitFor } from "./herdr";

const HOME = process.env.BAKERS_E2E_HOME ?? "";
const BIN = process.env.HERDR_APP ?? "herdr-app";
const MOD = "panel-split";
const DIR = join(HOME, "mods", MOD);

const MAIN = `import { View } from "gpui-kit";
import { v_flex } from "gpui-base";
import { setShared } from "herdr";
import Bakers from "./bakers.js";
import { box } from "./probe.js";
export default class PanelSplit extends View {
  init(p, cx) { this.inner = new Bakers(); this.inner.init(p, cx); }
  render(cx) {
    return v_flex()
      .id("panel-split")
      .size_full()
      .on_size_change((s) => setShared("${MOD}.list", s.width))
      .on_window_mouse_move(box("list"))
      .child(this.inner.render(cx));
  }
  async close(cx) { await this.inner.close(cx); }
}
`;

/** Shares the boxes of the last pointer move; a new move starts over, so none is stale. */
const PROBE = `import { setShared } from "herdr";
let at = "";
let boxes = {};
export const box = (name) => (e) => {
  const now = e.position.x + "/" + e.position.y;
  if (now !== at) boxes = {};
  at = now;
  boxes[name] = { x: e.position.x - e.local_position.x, width: e.bounds.width };
  setShared("${MOD}.boxes", { at, boxes: { ...boxes } });
};
`;

/** Code that shares an element's box; `name` is a JS expression. */
const at = (name: string) => `.on_window_mouse_move(box(${name}))`;

/** What the copy's files get: [the text, which occurs once, what follows it]. */
const PATCHES: Record<string, [string, string][]> = {
  "ticket/view/list.js": [
    [
      '.id("filter")',
      `.on_size_change((s) => setShared("${MOD}.field", s.width))${at('"list/header/field"')}`,
    ],
    ['.id("list-tools")', at('"list/header"')],
    ["this.refreshButton()", at('"list/header/refresh"')],
    ['button("list-menu", "...", () => this.menu())', at('"list/header/menu"')],
    [
      'button("new-ticket", "New ticket", () => openForm("create"), { primary: true })',
      at('"list/header/new-ticket"'),
    ],
    ['.id("filter-bar")', at('"list/bar"')],
    [".id(id)", at('"list/bar/" + id')],
    ['.id("rows")', at('"list/rows"')],
  ],
  "ui/components/card.js": [
    [`.id(\`row-\${vm.key}\`)`, at('"list/rows/" + vm.key')],
    ["div().font_family(MONO_FONT)", at('"list/rows/" + vm.key + "/id"')],
    ["pill(vm.state, { size: 11 })", at('"list/rows/" + vm.key + "/state"')],
    [".child(vm.type)", at('"list/rows/" + vm.key + "/type"')],
    [".child(vm.age)", at('"list/rows/" + vm.key + "/age"')],
    [".max_h(TITLE_LINE * 2)", at('"list/rows/" + vm.key + "/title"')],
    ["pill(l, { size: 11, px: 6 })", at('"list/rows/" + vm.key + "/label-" + l')],
    ["statusLine(null, { ...vm.agent, size: 12 })", at('"list/rows/" + vm.key + "/agent"')],
  ],
};

function patch(file: string, patches: [string, string][]) {
  const path = join(DIR, file);
  let code = readFileSync(path, "utf8");
  for (const [text, more] of patches) {
    const parts = code.split(text);
    if (parts.length !== 2) throw new Error(`${file}: expected ${text} exactly once`);
    code = parts.join(text + more);
  }
  writeFileSync(path, `import { box } from "../../probe.js";\n${code}`);
}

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
  let pointer = 0;

  async function resize(w: number, h: number) {
    xdotool("windowsize", window, w, h);
    await waitFor(
      async () => (windowSize(window).width === w ? true : null),
      5000,
      `a window ${w} px wide`,
      100,
    );
  }

  /** Every shared box, as one pointer move finds them. */
  async function boxes(): Promise<Record<string, Box>> {
    const shared = () =>
      readShared(HOME)[`${MOD}.boxes`] as { at: string; boxes: Record<string, Box> } | undefined;
    const old = shared()?.at;
    pointer = pointer === 400 ? 420 : 400;
    xdotool("mousemove", "--window", window, pointer, 400);
    let seen = "";
    let since = 0;
    return waitFor(
      async () => {
        const now = shared();
        if (!now || now.at === old) return null;
        const text = JSON.stringify(now);
        if (text !== seen) {
          seen = text;
          since = Date.now();
        }
        return Date.now() - since >= 1000 ? now.boxes : null;
      },
      10_000,
      "the boxes of the list's parts",
      100,
    );
  }

  /** The list's width with the panel hidden (the whole work area) and shown. */
  async function measure(w: number) {
    await resize(w, 900);
    run("layout.hide", { id: "panel" });
    await settled();
    const whole = width("list");
    const wide = await boxes();
    run("layout.show", { id: "panel" });
    await settled();
    const m = { window: w, whole, list: width("list"), field: width("field") };
    const narrow = await boxes();
    // The job log keeps the numbers.
    process.stdout.write(`panel-split: ${JSON.stringify(m)}\n`);
    process.stdout.write(`panel-split: boxes at ${w} px: ${JSON.stringify(narrow)}\n`);
    return { ...m, wide, narrow };
  }

  beforeAll(async () => {
    cpSync(join(import.meta.dir, "../../mods/bakers"), DIR, { recursive: true });
    renameSync(join(DIR, "main.js"), join(DIR, "bakers.js"));
    writeFileSync(join(DIR, "main.js"), MAIN);
    writeFileSync(join(DIR, "probe.js"), PROBE);
    for (const [file, patches] of Object.entries(PATCHES)) patch(file, patches);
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

  test("at 1440 px nothing in the header, the filter bar or a card is cut off", async () => {
    const m = await measure(1440);
    // 220 px as drawn; less only where the buttons beside it need the room.
    expect(m.field).toBeGreaterThanOrEqual(120);
    expect(m.field).toBeLessThanOrEqual(220);

    const names = Object.keys(m.narrow);
    const controls = ["projects", "my-runs", "mine", "state", "label", "type"];
    for (const name of [
      "list/header/field",
      "list/header/refresh",
      "list/header/menu",
      "list/header/new-ticket",
      ...controls.map((c) => `list/bar/filter-${c}`),
    ])
      expect(names).toContain(name);
    const cards = names.filter((n) => /^list\/rows\/[^/]+$/.test(n));
    expect(cards.length).toBeGreaterThan(0);
    for (const card of cards)
      for (const part of ["id", "state", "type", "age", "title", "agent"])
        expect(names).toContain(`${card}/${part}`);

    expect(cutOff(m.narrow)).toEqual([]);

    // A part can also lie inside because it was squeezed, its text wrapped or shortened: each
    // keeps the width it has in the whole work area. The field and the titles may give way.
    const squeezed = names.filter(
      (n) =>
        !names.some((o) => o.startsWith(`${n}/`)) &&
        !/\/(field|title)$/.test(n) &&
        m.narrow[n].width < (m.wide[n]?.width ?? Number.POSITIVE_INFINITY) - 1,
    );
    expect(squeezed).toEqual([]);
  });

  test("in a narrower window the / field gives way and the buttons stay whole", async () => {
    const m = await measure(1100);
    expect(m.field).toBeLessThan(220);
    expect(cutOff(m.narrow).filter((n) => n.startsWith("list/header"))).toEqual([]);
    for (const button of ["list/header/refresh", "list/header/menu", "list/header/new-ticket"])
      expect(m.narrow[button].width).toBeCloseTo(m.wide[button].width, 0);
  });
});
