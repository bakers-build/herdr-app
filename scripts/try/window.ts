// A test window and its herdr-core: starting, asking, closing. `env` is always tryEnv's, so no call
// here can reach the everyday Herdr or its core.
import { closeSync, existsSync, openSync, readFileSync } from "node:fs";
import { run } from "./tools";

type TestEnv = Record<string, string>;
export type Wait = { timeoutMs: number; pollMs: number };

const call = (bin: string, env: TestEnv, ...args: string[]) =>
  run([bin, ...args], { env, ms: 10_000 });

/** What is read of the answers of `herdr-app status`, `herdr-app ls`, `hc ls` and `hc get`. */
type Answer = {
  layout?: string | null;
  spaces?: { machine?: unknown }[];
  terminals?: { address: string }[];
  labels?: Record<string, string>;
};

const parse = (text: string): Answer | null => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

/** Polls until `probe` holds; false when it does not within the time. */
export async function until(probe: () => Promise<boolean>, w: Wait): Promise<boolean> {
  const end = Date.now() + w.timeoutMs;
  while (!(await probe())) {
    if (Date.now() >= end) return false;
    await Bun.sleep(w.pollMs);
  }
  return true;
}

/** What `herdr-app status` says; null while the window does not answer. */
export async function windowStatus(bin: string, env: TestEnv): Promise<Answer | null> {
  const { code, out } = await call(bin, env, "status");
  return code === 0 ? parse(out) : null;
}

/** Runs a command of the window; throws with Herdr's reason. */
export async function windowDo(bin: string, env: TestEnv, ...args: string[]): Promise<void> {
  const { code, out, err } = await call(bin, env, "do", ...args);
  if (code !== 0) throw new Error(`herdr-app do ${args.join(" ")}: ${err || out}`);
}

/** Whether this computer has a space; tabs need one. */
export async function hasSpace(bin: string, env: TestEnv): Promise<boolean> {
  const spaces = parse((await call(bin, env, "ls")).out)?.spaces ?? [];
  return spaces.some((s) => !s.machine);
}

/** Starts the window as a program that outlives this one, and waits until it answers. */
export async function openWindow(bin: string, env: TestEnv, log: string, w: Wait): Promise<void> {
  const fd = openSync(log, "w");
  let app: Bun.Subprocess;
  try {
    app = Bun.spawn([bin], { cwd: env.HOME, env, detached: true, stdio: ["ignore", fd, fd] });
  } finally {
    closeSync(fd);
  }
  app.unref();
  const answers = await until(async () => {
    if (app.exitCode !== null || app.signalCode !== null)
      throw new Error(`Herdr ended at once: ${readFileSync(log, "utf8").trim().slice(-500)}`);
    return (await windowStatus(bin, env)) !== null;
  }, w);
  if (!answers) throw new Error("the window does not answer");
}

/** Closes the window if it is open. One that hangs still counts as open. */
export async function closeWindow(
  bin: string,
  env: TestEnv,
  platform: NodeJS.Platform,
  w: Wait,
): Promise<void> {
  const closed = async () => {
    const { code, err } = await call(bin, env, "status");
    return code !== 0 && err.includes("no Herdr window at");
  };
  if (await closed()) return;
  // app.quit is macOS only; on Linux closing the window quits.
  await call(bin, env, "do", platform === "darwin" ? "app.quit" : "window.close");
  if (!(await until(closed, w)))
    throw new Error("the test window did not close: quit it by hand and run this again");
}

/** The tickets whose agent runs live in the test window's own core, not on its machines. */
export async function runTickets(core: string, env: TestEnv): Promise<string[]> {
  // Asking a core that is not there would start it.
  if (!existsSync(env.HC_SOCKET)) return [];
  const ls = await call(core, env, "ls", "--json");
  const terminals = parse(ls.out)?.terminals;
  if (ls.code !== 0 || !Array.isArray(terminals))
    throw new Error(`cannot list the test window's terminals: ${ls.err || ls.out}`);
  const local = terminals.map((t) => t.address).filter((a) => !a.includes("/"));
  // The list carries no labels (herdr-core 0.1.23).
  const all = await Promise.all(local.map((a) => call(core, env, "get", a, "--json")));
  return all.flatMap((r) => parse(r.out)?.labels?.["bakers.ticket"] || []);
}

/** Ends the test window's core with every terminal in it. */
export async function stopCore(core: string, env: TestEnv): Promise<void> {
  const { code, out, err } = await run([core, "server", "stop"], { env, ms: 60_000 });
  if (code !== 0) throw new Error(`cannot stop the test window's herdr-core: ${err || out}`);
}
