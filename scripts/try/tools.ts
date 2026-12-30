// The programs a test window needs, each found where the everyday Herdr finds it, with a message
// that says what to do when one is missing. Runs programs for `bun run try`.
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { delimiter, join } from "node:path";
import type { Env } from "./place";

export type Tools = { herdr: string; core: string; bakers: string; version: string };

export type Ran = { code: number; out: string; err: string };

/** Runs a program to its end; one that cannot start, or takes longer than `ms`, has failed. */
export async function run(cmd: string[], o: { env: Env; cwd?: string; ms?: number }): Promise<Ran> {
  try {
    const p = Bun.spawn(cmd, {
      cwd: o.cwd,
      env: o.env,
      stdin: "ignore",
      stdout: "pipe",
      stderr: "pipe",
      timeout: o.ms,
    });
    const [out, err, code] = await Promise.all([
      new Response(p.stdout).text(),
      new Response(p.stderr).text(),
      p.exited,
    ]);
    return { code, out: out.trim(), err: err.trim() };
  } catch (e) {
    return { code: 127, out: "", err: e instanceof Error ? e.message : String(e) };
  }
}

const onPath = (name: string, env: Env) => Bun.which(name, { PATH: env.PATH ?? "" });

/** Herdr's app; $HERDR_APP names another build, as for the other scripts. */
export function findHerdr(env: Env, userHome: string): string {
  const local = join(userHome, ".local", "bin", "herdr-app");
  const found = env.HERDR_APP || onPath("herdr-app", env) || (existsSync(local) ? local : null);
  if (found && existsSync(found)) return found;
  throw new Error("no herdr-app on the PATH or in ~/.local/bin: install Herdr and start it once");
}

/** What to start for the window: on macOS the link in ~/.local/bin leads into the app's bundle,
 *  where the program finds its Info.plist only under its own path. */
export function windowProgram(herdr: string): string {
  const real = realpathSync(herdr);
  return real.endsWith(".app/Contents/MacOS/Herdr") ? real : herdr;
}

/** The home of the everyday Herdr. */
export const everydayHome = (env: Env, userHome: string) =>
  env.HERDR_APP_HOME || join(userHome, ".config", "herdr-app");

/** herdr-core as Herdr looks for it (herdr-app v0.1.21, src/core_bin.rs): the one its settings name,
 *  then the PATH, then the usual places. Another program may be called hc, too. */
export async function findCore(env: Env, userHome: string): Promise<string> {
  let named: unknown;
  try {
    named = JSON.parse(
      readFileSync(join(everydayHome(env, userHome), "settings.json"), "utf8"),
    ).core;
  } catch {
    // no settings, or none that can be read: Herdr goes on without them, too
  }
  const dirs = [
    ...(env.PATH ?? "").split(delimiter).filter(Boolean),
    ...[".local/bin", ".local/share/mise/shims", ".nix-profile/bin", ".cargo/bin"].map((d) =>
      join(userHome, d),
    ),
    ...["/opt/homebrew/bin", "/usr/local/bin", "/run/current-system/sw/bin"],
    ...["current", "Herdr Core.app"].map((d) =>
      join(userHome, ".local/share/herdr-core", d, "Contents/MacOS"),
    ),
  ];
  const candidates = dirs.flatMap((d) => [join(d, "herdr-core"), join(d, "hc")]);
  if (typeof named === "string") candidates.unshift(named.replace(/^~(?=\/)/, userHome));
  for (const bin of candidates)
    if (existsSync(bin)) {
      const { code, out } = await run([bin, "--version"], { env, ms: 5000 });
      if (code === 0 && out.startsWith("hc ")) return bin;
    }
  throw new Error("no herdr-core found: start Herdr once, it installs it");
}

/** Everything `open` needs; `bakers` must be signed in. */
export async function findTools(env: Env, userHome: string): Promise<Tools> {
  const herdr = findHerdr(env, userHome);
  const asked = await run([herdr, "--version"], { env, ms: 10_000 });
  const version = /\d+\.\d+\.\d+\S*/.exec(asked.out)?.[0];
  if (asked.code !== 0 || !version)
    throw new Error(`${herdr} --version failed: ${asked.err || asked.out}`);
  const core = await findCore(env, userHome);
  const bakers = onPath("bakers", env);
  if (!bakers) throw new Error("no bakers CLI on the PATH: install it and sign in");
  // In the home folder, as the test window calls it: a project's folder may name another connection.
  const token = await run([bakers, "auth", "token"], { env, cwd: userHome, ms: 30_000 });
  if (token.code !== 0)
    throw new Error(
      `the bakers CLI is not signed in: run bakers auth login\n${token.err.split("\n")[0]}`,
    );
  return { herdr, core, bakers, version };
}
