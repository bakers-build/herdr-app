// The fonts and themes in a real Herdr window of its own, as the installer leaves them: which theme
// shows is Herdr's decision, so no stubbed test sees it. A fixture mod (tests/fixtures/look) tells
// what the window shows. Runs only from tests/e2e/run.ts, against its server.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { cpSync } from "node:fs";
import { join } from "node:path";
import { install } from "../../scripts/install";
import { herdrCli, readShared, setAppearance, waitFor } from "./herdr";
import { type HerdrWindow, startWindow } from "./session";

const ON = Boolean(process.env.BAKERS_E2E_HOME);
const ROOT = join(import.meta.dir, "../..");
const MODES = { light: "#fffdf8", dark: "#221a11" };

type Look = { fonts: string[]; background: string; theme: string; dark: boolean };

describe.skipIf(!ON)("the look", () => {
  let win: HerdrWindow;
  const look = () => readShared(win.home).look as Look | undefined;
  const shows = (what: string, ok: (l: Look) => boolean) =>
    waitFor(
      async () => {
        const l = look();
        if (l && ok(l)) return l;
        throw new Error(`the window shows ${l?.theme} on ${l?.background}`);
      },
      15_000,
      what,
      100,
    );
  const mode = async (to: "light" | "dark") => {
    setAppearance(win.home, to);
    await shows(`${to} mode`, (l) => l.dark === (to === "dark"));
  };
  const run = (command: string, args: object) => {
    const r = herdrCli(win.bin, win.env, "do", command, JSON.stringify(args));
    if (r.code !== 0) throw new Error(`herdr-app do ${command}: ${r.text}`);
  };

  beforeAll(async () => {
    win = await startWindow({
      server: {
        url: process.env.BAKERS_E2E_URL ?? "",
        key: process.env.BAKERS_E2E_KEY ?? "",
        project: process.env.BAKERS_E2E_PROJECT ?? "",
        ticket: "",
        stop() {},
      },
      tree: ROOT,
      log: (line) => process.stdout.write(`look: ${line}\n`),
    });
    cpSync(join(ROOT, "tests/fixtures/look"), join(win.home, "mods/look"), { recursive: true });
    // Herdr may not have found the new folder yet.
    await waitFor(
      async () => {
        if (!look()) run("mod.open", { name: "look" });
        await Bun.sleep(700);
        return look() ?? null;
      },
      20_000,
      "the fixture mod",
    );
  }, 120_000);
  afterAll(() => win?.stop());

  test("the web's three font families are there without an installation", async () => {
    const { fonts } = await shows("the fonts", (l) => l.fonts.includes("Spline Sans"));
    for (const family of ["Spline Sans", "Spline Sans Mono", "Bricolage Grotesque"])
      expect(fonts).toContain(family);
  });

  test("the bakers theme follows the mode, without a restart", async () => {
    for (const to of ["light", "dark", "light"] as const) {
      await mode(to);
      const l = await shows(`bakers in ${to}`, (l) => l.background.toLowerCase() === MODES[to]);
      expect(l.theme).toBe(`bakers-${to}`);
    }
  });

  test("a picked theme wins, also after the installer ran again", async () => {
    await mode("dark"); // moss is a dark theme: it takes the dark half
    run("app.theme", { name: "moss" });
    const { background } = await shows("moss", (l) => l.theme === "moss");
    await install({ home: win.home, log: () => {}, herdr: async () => ({ code: 127, out: "" }) });
    await Bun.sleep(3000); // Herdr has read what the installer wrote
    expect(look()).toMatchObject({ theme: "moss", background });
    // the other mode still has ours
    await mode("light");
    await shows("bakers in light", (l) => l.background.toLowerCase() === MODES.light);
  });
});
