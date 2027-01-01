// A long popup in the real Herdr window: real wheel and key events (xdotool, X11) on the shared
// PopupList. The stubbed tests cannot show whether Herdr scrolls. A copy of the mod shows 42 rows;
// a chosen row writes its index to shared state, so clicking one fixed screen point tells which
// row lies there. Runs only from tests/e2e/run.ts, where xdotool is installed.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { cpSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { herdrCli, readShared, waitFor } from "./herdr";

const HOME = process.env.BAKERS_E2E_HOME ?? "";
const BIN = process.env.HERDR_APP ?? "herdr-app";
const MOD = "popup-scroll";
const DIR = join(HOME, "mods", MOD);
/** The popup's distance from the top of the window. */
const TOP = 40;

const MAIN = `import { View } from "gpui-kit";
import { setShared } from "herdr";
import { PopupList } from "./ui/components/menu.js";
class Rows extends PopupList {
  width = 260;
  items() {
    return Array.from({ length: 42 }, (_, i) =>
      i === 0 || i === 21
        ? { key: "h" + i, label: "Heading " + i, heading: true, disabled: true }
        : {
            key: String(i),
            label: "Row " + i,
            hint: String(i),
            choose: () => setShared("${MOD}", { row: i, at: Date.now() }),
          },
    );
  }
}
export default class PopupScroll extends View {
  init(p, cx) { this.inner = new Rows(); this.inner.init(p, cx); }
  render(cx) { return this.inner.render(cx); }
}
`;

function xdotool(...args: (string | number)[]): string {
  const r = Bun.spawnSync(["xdotool", ...args.map(String)], { stderr: "pipe" });
  if (r.exitCode !== 0) throw new Error(`xdotool ${args.join(" ")}: ${r.stderr}`);
  return r.stdout.toString().trim();
}

let point = { x: 0, y: 0 };

type Choice = { row: number; at: number };
const last = () => (readShared(HOME)[MOD] as Choice | undefined) ?? null;

/** The row `act` chooses; rejects when it chooses none. */
async function chosenBy(act: () => void): Promise<number> {
  const before = last()?.at ?? 0;
  act();
  const choice = await waitFor(
    async () => {
      const l = last();
      return l && l.at !== before ? l : null;
    },
    5000,
    "a chosen row",
    100,
  );
  return choice.row;
}

/** Clicks, or wheels (button 4 up, 5 down), at the fixed point. */
function press(button: number, times = 1) {
  xdotool("mousemove", point.x, point.y);
  xdotool("click", "--repeat", times, "--delay", 60, button);
}
const rowAtPoint = () => chosenBy(() => press(1));
const rowEntered = () => chosenBy(() => xdotool("key", "Return"));

/** Gives the window time to draw what the input moved. */
const settle = () => Bun.sleep(900);
async function wheel(button: 4 | 5, steps: number) {
  press(button, steps);
  await settle();
}
async function keys(name: "Up" | "Down", times: number) {
  xdotool("key", "--delay", 60, "--repeat", times, name);
  await settle();
}

describe.skipIf(!HOME || !Bun.which("xdotool"))("a popup with more rows than fit", () => {
  beforeAll(async () => {
    cpSync(join(import.meta.dir, "../../mods/bakers"), DIR, { recursive: true });
    writeFileSync(join(DIR, "main.js"), MAIN);
    writeFileSync(
      join(DIR, "mod.json"),
      JSON.stringify({
        place: "none",
        overlay: { kind: "popup", at: "top", offset: TOP, width: 260 },
      }),
    );
    await Bun.sleep(3000); // Herdr finds the new mod folder
    const window = xdotool("search", "--onlyvisible", "--name", ".*").split("\n").pop() ?? "";
    const geometry = xdotool("getwindowgeometry", "--shell", window);
    const num = (key: string) => Number(new RegExp(`^${key}=(-?\\d+)`, "m").exec(geometry)?.[1]);
    point = { x: num("X") + Math.round(num("WIDTH") / 2), y: num("Y") + TOP + 105 };
    xdotool("windowfocus", window);
    const open = herdrCli(BIN, process.env, "do", "mod.open", "--name", MOD);
    if (open.code !== 0) throw new Error(`mod.open ${MOD}: ${open.text}`);
    await Bun.sleep(2000);
  });

  afterAll(() => {
    herdrCli(BIN, process.env, "do", "overlay.close");
    rmSync(DIR, { recursive: true, force: true });
  });

  test("the wheel reaches the last rows and comes back", async () => {
    const start = await rowAtPoint();
    expect(start).toBeLessThan(10);
    await wheel(5, 5);
    const further = await rowAtPoint();
    expect(further).toBeGreaterThan(start);
    await wheel(5, 60);
    expect(await rowAtPoint()).toBeGreaterThan(30);
    await wheel(4, 80);
    expect(await rowAtPoint()).toBe(start);
  });

  // The popup shows about twelve rows: the one at the point is within eleven of the selected one.
  test("the rows follow the keyboard, wrap-around included", async () => {
    await keys("Down", 25);
    expect(await rowEntered()).toBe(27);
    const near = await rowAtPoint();
    expect(near).toBeGreaterThan(16);
    expect(near).toBeLessThanOrEqual(27);
    await keys("Down", 15);
    expect(await rowEntered()).toBe(1);
    expect(await rowAtPoint()).toBeLessThan(10);
    await keys("Up", 1);
    expect(await rowEntered()).toBe(41);
    expect(await rowAtPoint()).toBeGreaterThan(30);
  });
});
