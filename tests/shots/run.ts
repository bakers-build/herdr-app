// Takes the shots of a UI change: one seeded bakers server, then per side (before, after) one real
// Herdr window with that side's mod, in which every scene of scenes.ts is opened and shot. Runs in
// the container scripts/shots/take.js starts, under xvfb-run with a screen of the window's size.
//   bun tests/shots/run.ts <before-tree> <after-tree> <out>
// Writes <scene>-<side>.png and scenes.json into <out>. A failure ends with exit code 1 and
// `shots: <side>/<scene>: <reason>` as the last line of stdout; all else goes to stderr.

import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { ShotScene } from "../../scripts/shots/site.js";
import { herdrCli, readShared, statusErrors, tabNames, waitFor } from "../e2e/herdr";
import { type HerdrWindow, openTickets, startWindow } from "../e2e/session";
import { SHOTS_SERVER, type Server, startServer } from "../server/bakers-server";
import { steady } from "./capture";
import { SCENES, type Scene, type SceneWindow } from "./scenes";

type Side = "before" | "after";
const SIZE = { width: 1440, height: 900 };
/** A view may stand still while it still loads: the time its reads get before the first picture. */
const SETTLE_MS = 2000;
const log = (line: string) => process.stderr.write(`shots: ${line}\n`);

function xdotool(...args: (string | number)[]): string {
  const r = Bun.spawnSync(["xdotool", ...args.map(String)], { stderr: "pipe" });
  if (r.exitCode !== 0) throw new Error(`xdotool ${args.join(" ")}: ${r.stderr}`);
  return r.stdout.toString().trim();
}

/** Puts the only window of the screen at 0,0 in the size of the shots; without a window manager
 *  it gets the keyboard only when told. */
async function fit() {
  const id = xdotool("search", "--onlyvisible", "--name", ".*").split("\n").pop() ?? "";
  xdotool("windowmove", id, 0, 0, "windowsize", id, SIZE.width, SIZE.height);
  await waitFor(
    async () => {
      const now = xdotool("getwindowgeometry", "--shell", id);
      const is = (key: string, value: number) => new RegExp(`^${key}=${value}$`, "m").test(now);
      return is("X", 0) && is("Y", 0) && is("WIDTH", SIZE.width) && is("HEIGHT", SIZE.height)
        ? true
        : null;
    },
    10_000,
    `a window of ${SIZE.width} x ${SIZE.height} at 0,0`,
    100,
  );
  xdotool("windowfocus", id);
  // Off every row and button, so none is drawn as hovered.
  xdotool("mousemove", SIZE.width - 1, SIZE.height - 1);
}

function sceneWindow(window: HerdrWindow, tickets: Map<string, string>): SceneWindow {
  const cli = (...args: string[]) => herdrCli(window.bin, window.env, ...args);
  return {
    do(command, args) {
      const r = cli("do", command, ...(args ? [JSON.stringify(args)] : []));
      if (r.code !== 0) throw new Error(`herdr-app do ${command}: ${r.text.trim()}`);
    },
    shared: () => readShared(window.home),
    status: () => cli("status").json,
    tabs: () => tabNames(cli("ls").json),
    key: (name) => void xdotool("key", name),
    wait: (probe, what) => waitFor(probe, 60_000, what, 100),
    tickets,
  };
}

/** Closes what the scene before left open. */
async function closeOverlays(w: SceneWindow) {
  const open = () => (w.status()?.overlays ?? []) as string[];
  await waitFor(
    async () => {
      if (open().length === 0) return true;
      w.do("overlay.close");
      return null;
    },
    10_000,
    "the overlays to close",
    200,
  );
}

async function shoot(window: HerdrWindow, file: string): Promise<boolean> {
  const tmp = join(dirname(window.home), "shot.png");
  await Bun.sleep(SETTLE_MS);
  const shot = await steady(async () => {
    rmSync(tmp, { force: true });
    const r = herdrCli(window.bin, window.env, "shot", tmp);
    if (r.code !== 0) throw new Error(`herdr-app shot: ${r.text.trim()}`);
    return readFileSync(tmp);
  });
  writeFileSync(file, shot.png);
  return shot.steady;
}

type Job = { server: Server; tree: string; side: Side; out: string };

/** Shoots one side; returns the scenes whose last picture still changed. */
async function shootSide(o: Job): Promise<string[]> {
  const unsteady: string[] = [];
  let at = o.side as string;
  let window: HerdrWindow | null = null;
  try {
    window = await startWindow({ ...o, known: true, log: (l) => log(`${o.side}: ${l}`) });
    await fit();
    const w = sceneWindow(window, await openTickets(o.server));
    for (const scene of scenesOf(o.side)) {
      at = `${o.side}/${scene.name}`;
      await closeOverlays(w);
      await scene.show(w);
      if (!(await shoot(window, join(o.out, `${scene.name}-${o.side}.png`)))) unsteady.push(at);
      const errors = statusErrors(w.status());
      if (errors.length > 0) throw new Error(errors.join("; "));
      log(at);
    }
  } catch (e) {
    window?.dump();
    throw new Error(`${at}: ${(e as Error).message}`);
  } finally {
    await window?.stop();
  }
  return unsteady;
}

const scenesOf = (side: Side): Scene[] => SCENES.filter((s) => (s.only ?? side) === side);

const file = (scene: Scene, side: Side) =>
  scenesOf(side).includes(scene) ? `${scene.name}-${side}.png` : null;

if (import.meta.main) {
  const [before, after, out] = process.argv.slice(2);
  let code = 1;
  let last = "";
  try {
    const server = await startServer({ ...SHOTS_SERVER, log });
    const unsteady = [
      ...(await shootSide({ server, tree: before, side: "before", out })),
      ...(await shootSide({ server, tree: after, side: "after", out })),
    ];
    const scenes: ShotScene[] = SCENES.map((s) => ({
      name: s.name,
      title: s.title,
      before: file(s, "before"),
      after: file(s, "after"),
    }));
    writeFileSync(join(out, "scenes.json"), JSON.stringify(scenes));
    for (const at of unsteady) log(`${at} still changed after 15 s; the last picture counts`);
    code = 0;
  } catch (e) {
    last = `shots: ${(e as Error).message.replaceAll("\n", " ")}\n`;
  } finally {
    // By name, also when the server failed half way.
    Bun.spawnSync(["docker", "rm", "-f", SHOTS_SERVER.name]);
  }
  process.stdout.write(last);
  process.exit(code);
}
