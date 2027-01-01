// Takes the shots of a UI change: one seeded bakers server, then per side (before, after) one real
// Herdr window with that side's mod, in which every scene of scenes.ts is opened and shot. Runs in
// the container scripts/shots/take.js starts, under xvfb-run with a screen of the window's size.
//   bun tests/shots/run.ts <before-tree> <after-tree> <out> <TICKET>
// Writes <scene>-<side>.png and scenes.json into <out>. A failure ends with exit code 1 and
// `shots: <side>/<scene>: <reason>` as the last line of stdout; all else goes to stderr.

import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { ShotScene } from "../../scripts/shots/site.js";
import {
  closeOverlays,
  herdrCli,
  readShared,
  setAppearance,
  statusErrors,
  tabNames,
  waitFor,
  xdotool,
} from "../e2e/herdr";
import {
  type HerdrWindow,
  openTickets,
  runningThreads,
  startTerminal,
  startWindow,
} from "../e2e/session";
import { SHOTS_SERVER, type Server, startServer } from "../server/bakers-server";
import { common, frames, steady } from "./capture";
import { SCENES, type Scene, type SceneWindow, type Side, scenesOf } from "./scenes";

const SIZE = { width: 1440, height: 900 };
/** A view may stand still while it still loads: the time its reads get before the first picture. */
const SETTLE_MS = 2000;
const DARK = "-dark";
const log = (line: string) => process.stderr.write(`shots: ${line}\n`);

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

type Seed = Pick<SceneWindow, "project" | "tickets" | "threads">;

function sceneWindow(window: HerdrWindow, seed: Seed): SceneWindow {
  const started = new Set<string>();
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
    click(x, y) {
      xdotool("mousemove", x, y, "click", 1);
      xdotool("mousemove", SIZE.width - 1, SIZE.height - 1); // so nothing is drawn as hovered
    },
    wait: (probe, what) => waitFor(probe, 60_000, what, 100),
    terminal(labels, text) {
      const key = JSON.stringify(labels);
      if (started.has(key)) return;
      started.add(key);
      startTerminal(window, labels, ["sh", "-c", 'printf "%s" "$1"; exec cat', "sh", text]);
    },
    ...seed,
  };
}

async function picture(window: HerdrWindow): Promise<Uint8Array> {
  const tmp = join(dirname(window.home), "shot.png");
  rmSync(tmp, { force: true });
  const r = herdrCli(window.bin, window.env, "shot", tmp);
  if (r.code !== 0) throw new Error(`herdr-app shot: ${r.text.trim()}`);
  return new Uint8Array(readFileSync(tmp));
}

type Shot = { pictures: Uint8Array[]; steady: boolean };

/** The view's pictures, the one that counts first; more than one where a text cursor blinks. */
async function shoot(window: HerdrWindow): Promise<Shot> {
  const shot = await steady(() => picture(window));
  return { pictures: [shot.png, ...(await frames(() => picture(window)))], steady: shot.steady };
}

/** The same view in dark mode, as it stands: it is not opened again. */
async function shootDark(window: HerdrWindow, light: Shot): Promise<Shot> {
  setAppearance(window.home, "dark");
  try {
    await waitFor(
      async () => (common(light.pictures, [await picture(window)]) ? null : true),
      10_000,
      "dark mode",
      200,
    );
    return await shoot(window);
  } finally {
    setAppearance(window.home, "light");
  }
}

type Job = { server: Server; tree: string; side: Side; ticket: string };
/** A scene's name → its pictures. */
type Shots = Map<string, Uint8Array[]>;

/** Shoots every scene of one side. */
async function shootSide(o: Job): Promise<Shots> {
  const shots: Shots = new Map();
  let at = o.side as string;
  let window: HerdrWindow | null = null;
  try {
    window = await startWindow({
      ...o,
      log: (l) => log(`${o.side}: ${l}`),
      // Before HERDRAPP-68 a list of every project broke at the seed's tickets without a state.
      shared: { "bakers.projects": [o.server.project] },
    });
    setAppearance(window.home, "light");
    await fit();
    const w = sceneWindow(window, {
      project: o.server.project,
      tickets: await openTickets(o.server),
      threads: await runningThreads(o.server),
    });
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

/** Writes a scene's pictures and tells whether its two sides differ. */
function write(
  scene: Pick<Scene, "name" | "title">,
  out: string,
  shots: Record<Side, Shots>,
): ShotScene {
  const before = shots.before.get(scene.name);
  const after = shots.after.get(scene.name);
  const both = before && after ? common(before, after) : null;
  const file = (side: Side, pictures: Uint8Array[] | undefined) => {
    if (!pictures) return null;
    const name = `${scene.name}-${side}.png`;
    writeFileSync(join(out, name), both ?? pictures[0]);
    return name;
  };
  return {
    name: scene.name,
    title: scene.title,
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
    const server = await startServer({ ...SHOTS_SERVER, log });
    const shots = {
      before: await shootSide({ server, tree: before, side: "before", ticket }),
      after: await shootSide({ server, tree: after, side: "after", ticket }),
    };
    // A view another ticket removed is on neither side.
    const both = SCENES.flatMap(({ name, title }) => [
      { name, title },
      { name: name + DARK, title: `${title}, dark` },
    ]);
    const taken = both.filter((s) => shots.before.has(s.name) || shots.after.has(s.name));
    const scenes = taken.map((s) => write(s, out, shots));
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
