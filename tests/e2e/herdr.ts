// Driving the real Herdr window in the E2E run: the isolated environment, polling, and reading
// `herdr-app ls` / `status` and the window's shared.json (shapes: tests/fixtures/herdr-*.json).

import { readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

type Env = Record<string, string | undefined>;

/** Selections of the developer's own bakers sign-in, never passed on. */
const DROPPED = /^(BAKERS_CONFIG|BAKERS_CONNECTION|BAKERS_HOME|DROPSH_.*)$/;

/**
 * The environment for Herdr and the bakers CLI: every home under `tmp` (HOME and XDG_* isolate
 * herdr-core and the CLI's session store, ~/.config/dropsh), the rest of `base` kept (PATH,
 * DISPLAY from xvfb-run).
 */
export function e2eEnv(base: Env, tmp: string): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(base)) if (v !== undefined && !DROPPED.test(k)) env[k] = v;
  const home = join(tmp, "home");
  return {
    ...env,
    HOME: home,
    // herdr-core and the CLI may follow XDG over HOME: never the developer's directories.
    XDG_CONFIG_HOME: join(home, ".config"),
    XDG_DATA_HOME: join(home, ".local", "share"),
    XDG_STATE_HOME: join(home, ".local", "state"),
    XDG_CACHE_HOME: join(home, ".cache"),
    XDG_RUNTIME_DIR: join(tmp, "run"),
    HERDR_APP_HOME: join(tmp, "herdr"),
    BAKERS_HOME: join(tmp, "bakers"),
    BAKERS_CONNECTION: "e2e",
  };
}

/** Where the run's temp directory goes: macOS limits socket paths to 103 bytes. */
export function tempRoot(platform: string = process.platform): string {
  return platform === "darwin" ? "/tmp" : tmpdir();
}

/** Polls `probe` until it gives a non-null value; rejects after `ms` with the last error. */
export async function waitFor<T>(
  probe: () => Promise<T | null>,
  ms: number,
  what: string,
  every = 500,
): Promise<T> {
  const until = Date.now() + ms;
  let last = "";
  for (;;) {
    try {
      const v = await probe();
      if (v !== null && v !== undefined) return v;
    } catch (e) {
      last = e instanceof Error ? e.message : String(e);
    }
    if (Date.now() >= until)
      throw new Error(`waited ${ms} ms for ${what}${last ? `; last error: ${last}` : ""}`);
    await Bun.sleep(every);
  }
}

/** The tab names of this computer's spaces in `herdr-app ls` (remote machines left out). */
export function tabNames(ls: any): string[] {
  return (ls?.spaces ?? [])
    .filter((s: any) => !s.machine)
    .flatMap((s: any) => (s.tabs ?? []).map((t: any) => String(t.name)));
}

/** The file and mod errors `herdr-app status` reports, as text. */
export function statusErrors(status: any): string[] {
  return (status?.errors ?? []).map((e: unknown) =>
    typeof e === "string" ? e : JSON.stringify(e),
  );
}

export function layoutName(status: any): string | null {
  return typeof status?.layout === "string" ? status.layout : null;
}

/** The window's mod shared state ($HERDR_APP_HOME/shared.json); {} when missing or broken. */
export function readShared(home: string): Record<string, unknown> {
  try {
    return JSON.parse(readFileSync(join(home, "shared.json"), "utf8"));
  } catch {
    return {};
  }
}

function readJson(path: string): any {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}

/** Shows the window in this mode whatever the system's is; Herdr reads the file anew. */
export function setAppearance(home: string, mode: "light" | "dark") {
  const path = join(home, "settings.json");
  const settings = readJson(path) ?? {};
  writeFileSync(path, `${JSON.stringify({ ...settings, appearance: mode }, null, 2)}\n`);
}

function findNode(node: any, id: string): any {
  if (node?.id === id) return node;
  for (const c of node?.children ?? []) {
    const f = findNode(c, id);
    if (f) return f;
  }
  return null;
}

/** The bakers layout as Herdr stored it, and over it what was clicked: layouts/.state/bakers.json. */
const stored = (home: string) => readJson(join(home, "layouts", "bakers.json"));
const clicked = (home: string) =>
  readJson(join(home, "layouts", ".state", "bakers.json"))?.nodes ?? {};

/** The shown child of a stack of the bakers layout, or null. */
export const activeChild = (home: string, stack: string): string | null =>
  clicked(home)[stack]?.active ?? findNode(stored(home), stack)?.active ?? null;

/** Whether a node of the bakers layout is hidden. */
export const isHidden = (home: string, id: string): boolean =>
  clicked(home)[id]?.hidden ?? findNode(stored(home), id)?.hidden === true;

/** The terminals that stand in a stack of the bakers layout. */
export const terminalsIn = (home: string, stack: string): string[] =>
  (findNode(stored(home), stack)?.children ?? [])
    .map((c: any) => c.content?.terminal)
    .filter(Boolean)
    .map(String);

export type RunArea = {
  /** the panel's shown child: "run" for the run's terminal, "side" for a view */
  panel: string | null;
  active: string | null;
  terminals: string[];
};

/** The run's place in the bakers layout as Herdr stored it. */
export const runArea = (home: string): RunArea => ({
  panel: isHidden(home, "panel") ? null : activeChild(home, "panel-body"),
  active: activeChild(home, "run-stack"),
  terminals: terminalsIn(home, "run-stack"),
});

/** Runs `herdr-app <args>` (or any binary) and parses its JSON answer; json is null when none. */
export function herdrCli(
  bin: string,
  env: Record<string, string | undefined>,
  ...args: string[]
): { code: number; json: any; text: string } {
  const r = Bun.spawnSync([bin, ...args], { env, stderr: "pipe" });
  const text = r.stdout.toString();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    // not JSON
  }
  return { code: r.exitCode ?? 1, json, text };
}

/** Real input for the window (X11). */
export function xdotool(...args: (string | number)[]): string {
  const r = Bun.spawnSync(["xdotool", ...args.map(String)], { stderr: "pipe" });
  if (r.exitCode !== 0) throw new Error(`xdotool ${args.join(" ")}: ${r.stderr}`);
  return r.stdout.toString().trim();
}

/** Closes the overlays while `open` says so, with Escape: `overlay.close` can leave a window
 *  open and still report success. The window must have the keyboard. */
export async function closeOverlays(open: () => boolean) {
  await waitFor(
    async () => {
      if (!open()) return true;
      xdotool("key", "Escape");
      return null;
    },
    10_000,
    "the overlays to close",
    200,
  );
}

export type Box = { x: number; width: number };

/**
 * The boxes that reach past the left or right side of the box they are in, one rounding pixel
 * allowed. A name is a path: "list/bar/state" lies in "list/bar".
 */
export function cutOff(boxes: Record<string, Box>): string[] {
  return Object.keys(boxes).filter((name) => {
    if (!name.includes("/")) return false;
    const around = name.slice(0, name.lastIndexOf("/"));
    const outer = boxes[around];
    if (!outer) throw new Error(`${name}: no box ${around}`);
    const b = boxes[name];
    return b.x < outer.x - 1 || b.x + b.width > outer.x + outer.width + 1;
  });
}
