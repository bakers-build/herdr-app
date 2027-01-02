// The window of the shots: its size, what a scene can do in it, and its pictures in both modes.

import { readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { herdrCli, readShared, setAppearance, tabNames, waitFor, xdotool } from "../e2e/herdr";
import { type HerdrWindow, startTerminal } from "../e2e/session";
import { common, frames, steady } from "./capture";
import type { SceneWindow } from "./scenes";

export const SIZE = { width: 1440, height: 900 };

/** Puts the only window of the screen at 0,0 in the size of the shots; without a window manager
 *  it gets the keyboard only when told. */
export async function fit() {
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

export function sceneWindow(
  window: HerdrWindow,
  server: Pick<SceneWindow, "project" | "seed">,
): SceneWindow {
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
    point: (x, y) => void xdotool("mousemove", x, y),
    async drag(x, y, to) {
      xdotool("mousemove", x, y, "mousedown", 1);
      for (const at of [x + Math.sign(to - x) * 20, Math.round((x + to) / 2), to]) {
        xdotool("mousemove", at, y);
        await Bun.sleep(120);
      }
      xdotool("mouseup", 1);
      xdotool("mousemove", SIZE.width - 1, SIZE.height - 1);
      await Bun.sleep(1500);
    },
    wait: (probe, what) => waitFor(probe, 60_000, what, 100),
    terminal(labels, text) {
      const key = JSON.stringify(labels);
      if (started.has(key)) return;
      started.add(key);
      startTerminal(window, labels, ["sh", "-c", 'printf "%s" "$1"; exec cat', "sh", text]);
    },
    project: server.project,
    seed: server.seed,
  };
}

async function picture(window: HerdrWindow): Promise<Uint8Array> {
  const tmp = join(dirname(window.home), "shot.png");
  rmSync(tmp, { force: true });
  const r = herdrCli(window.bin, window.env, "shot", tmp);
  if (r.code !== 0) throw new Error(`herdr-app shot: ${r.text.trim()}`);
  return new Uint8Array(readFileSync(tmp));
}

export type Shot = { pictures: Uint8Array[]; steady: boolean };

/** The view's pictures, the one that counts first; more than one where a text cursor blinks. */
export async function shoot(window: HerdrWindow): Promise<Shot> {
  const shot = await steady(() => picture(window));
  return { pictures: [shot.png, ...(await frames(() => picture(window)))], steady: shot.steady };
}

/** The same view in dark mode, as it stands: it is not opened again. */
export async function shootDark(window: HerdrWindow, light: Shot): Promise<Shot> {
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
