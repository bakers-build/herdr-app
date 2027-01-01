// Takes the shots of a UI change: per side (before, after) a bakers server with the boards' world
// (tests/contract/shop.php) and one real Herdr window with that side's mod, in which every scene of
// scenes.ts is opened and shot. Runs in the container scripts/shots/take.js starts, under xvfb-run with a
// screen of the window's size.
//   bun tests/shots/run.ts <before-tree> <after-tree> <out> <TICKET>
// Writes <scene>-<side>.png, the boards as <scene>-board.png and scenes.json into <out>. A failure ends
// with exit code 1 and `shots: <side>/<scene>: <reason>` as the last line of stdout; all else goes to stderr.

import { copyFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ShotScene } from "../../scripts/shots/site.js";
import { closeOverlays, setAppearance, statusErrors } from "../e2e/herdr";
import { type HerdrWindow, startWindow } from "../e2e/session";
import { SHOTS_SERVER, startServer } from "../server/bakers-server";
import { boardOf } from "./boards";
import { common } from "./capture";
import { SCENES, type Scene, type Side, scenesOf } from "./scenes";
import { fit, SIZE, sceneWindow, shoot, shootDark } from "./window";

/** A view may stand still while it still loads: the time its reads get before the first picture. */
const SETTLE_MS = 2000;
const DARK = "-dark";
const log = (line: string) => process.stderr.write(`shots: ${line}\n`);

/** A scene's name → its pictures. */
type Shots = Map<string, Uint8Array[]>;

/** Shoots every scene of one side. A scene may go on from the first step of the world to the second, so
 *  each side has a server of its own. */
async function shootSide(o: { tree: string; side: Side; ticket: string }): Promise<Shots> {
  const shots: Shots = new Map();
  let at = o.side as string;
  let window: HerdrWindow | null = null;
  try {
    const server = await startServer({ ...SHOTS_SERVER, seed: "shop", log });
    window = await startWindow({ ...o, server, log: (l) => log(`${o.side}: ${l}`) });
    setAppearance(window.home, "light");
    await fit();
    const w = sceneWindow(window, server);
    for (const scene of scenesOf(SCENES, o.side, o.ticket)) {
      at = `${o.side}/${scene.name}`;
      await closeOverlays(() => (w.status()?.overlays ?? []).length > 0);
      await scene.show(w);
      await Bun.sleep(SETTLE_MS);
      const shot = await shoot(window);
      const dark = await shootDark(window, shot);
      shots.set(scene.name, shot.pictures);
      shots.set(scene.name + DARK, dark.pictures);
      const errors = statusErrors(w.status());
      if (errors.length > 0) throw new Error(errors.join("; "));
      log(
        shot.steady && dark.steady ? at : `${at} still changed after 15 s; the last picture counts`,
      );
    }
  } catch (e) {
    window?.dump();
    throw new Error(`${at}: ${(e as Error).message}`);
  } finally {
    await window?.stop();
  }
  return shots;
}

/** Writes a scene's pictures in one mode, its board beside them, and tells whether its two sides differ. */
function write(
  scene: Scene,
  mode: "" | typeof DARK,
  out: string,
  shots: Record<Side, Shots>,
): ShotScene {
  const name = scene.name + mode;
  const before = shots.before.get(name);
  const after = shots.after.get(name);
  const both = before && after ? common(before, after) : null;
  const file = (side: Side, pictures: Uint8Array[] | undefined) => {
    if (!pictures) return null;
    const path = `${name}-${side}.png`;
    writeFileSync(join(out, path), both ?? pictures[0]);
    return path;
  };
  const board = scene.board ? boardOf(scene.board, mode === DARK) : null;
  if (board) copyFileSync(board.png, join(out, `${name}-board.png`));
  return {
    name,
    title: mode ? `${scene.title}, dark` : scene.title,
    board: board && `${name}-board.png`,
    cut: board && board.cut(SIZE, scene.at),
    before: file("before", before),
    after: file("after", after),
    changed: !both,
  };
}

if (import.meta.main) {
  const [before, after, out, ticket] = process.argv.slice(2);
  let code = 1;
  let last = "";
  try {
    const shots = {
      before: await shootSide({ tree: before, side: "before", ticket }),
      after: await shootSide({ tree: after, side: "after", ticket }),
    };
    // A view another ticket removed is on neither side.
    const taken = SCENES.filter((s) => shots.before.has(s.name) || shots.after.has(s.name));
    const scenes = taken.flatMap((s) => [write(s, "", out, shots), write(s, DARK, out, shots)]);
    writeFileSync(join(out, "scenes.json"), JSON.stringify(scenes));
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
