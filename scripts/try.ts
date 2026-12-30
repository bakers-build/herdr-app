// Opens a branch's mod in a second Herdr beside the everyday one, with a Herdr home and a
// herdr-core of its own but the developer's own bakers sign-in: the tickets in it are real.
//   bun run try <ticket|branch>           opens the test window, or replaces it with the newest commit
//   bun run try --close <ticket|branch>   closes it and removes its folders
// Everything lies in ~/.herdr-try/<key> (scripts/try/place.ts). The checkout is only read; its git
// gets the ref refs/herdr-try/<key>.
import { existsSync } from "node:fs";
import { chmod, cp, mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { pickBranch } from "./try/branch";
import { addLabel } from "./try/label";
import {
  bakersWrapper,
  checkSockets,
  type Env,
  type Place,
  placeOf,
  tryEnv,
  tryRoot,
} from "./try/place";
import {
  everydayHome,
  findCore,
  findHerdr,
  findTools,
  run,
  type Tools,
  windowProgram,
} from "./try/tools";
import {
  closeWindow,
  hasSpace,
  openWindow,
  runTickets,
  stopCore,
  until,
  type Wait,
  windowDo,
  windowStatus,
} from "./try/window";

type Options = {
  repo?: string;
  env?: Env;
  userHome?: string;
  platform?: NodeJS.Platform;
  log?: (line: string) => void;
  timeoutMs?: number;
  pollMs?: number;
};

const OPEN_MS = 60_000;
const CLOSE_MS = 15_000;

function settings(o: Options) {
  const env = o.env ?? process.env;
  const wait = (ms: number): Wait => ({ timeoutMs: o.timeoutMs ?? ms, pollMs: o.pollMs ?? 200 });
  const platform = o.platform ?? process.platform;
  if (platform !== "darwin" && platform !== "linux")
    throw new Error("bun run try works on macOS and Linux only");
  return {
    repo: o.repo ?? fileURLToPath(new URL("..", import.meta.url)),
    env,
    userHome: o.userHome ?? env.HOME ?? homedir(),
    platform,
    log: o.log ?? ((line: string) => console.log(line)),
    opening: wait(OPEN_MS),
    closing: wait(CLOSE_MS),
  };
}
type Settings = ReturnType<typeof settings>;

const closeCommand = (branch: string) => `bun run try --close ${branch}`;

async function git(s: Settings, ...args: string[]): Promise<string> {
  const r = await run(["git", ...args], { env: s.env, cwd: s.repo });
  if (r.code !== 0) throw new Error(`git ${args[0]} failed: ${r.err}`);
  return r.out;
}

type Record = { branch: string; commit: string };

/** What try wrote into its folder; null for a folder it did not make. */
async function recordOf(file: string): Promise<Record | null> {
  try {
    const r = JSON.parse(await readFile(file, "utf8"));
    return typeof r?.branch === "string" ? r : null;
  } catch {
    return null;
  }
}

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

/** Unpacks the branch's newest commit beside the code that runs now; returns the commit. */
async function fetchCode(s: Settings, branch: string, place: Place): Promise<string> {
  const next = `${place.code}.new`;
  const tar = `${place.code}.tar`;
  const known = await recordOf(place.record);
  if (!known && existsSync(place.dir))
    throw new Error(`${place.dir} was not made by try: move it away`);
  try {
    // Into try's own ref only: no FETCH_HEAD, no tags, no remote branch of the checkout moves.
    const quiet = ["--quiet", "--no-tags", "--no-write-fetch-head", "--refmap="];
    await git(s, "fetch", ...quiet, "origin", `+refs/heads/${branch}:${place.ref}`);
    const commit = await git(s, "rev-parse", `${place.ref}^{commit}`);
    await rm(next, { recursive: true, force: true });
    await mkdir(place.dir, { recursive: true });
    if (!known) await writeFile(place.record, json({ branch, commit }));
    await mkdir(next);
    await git(s, "archive", "--format=tar", "-o", tar, commit);
    const unpacked = await run(["tar", "-xf", tar, "-C", next], { env: s.env });
    if (unpacked.code !== 0) throw new Error(`tar failed: ${unpacked.err}`);
    if (!existsSync(join(next, "scripts", "install.ts")))
      throw new Error(`${branch} has no scripts/install.ts: it cannot be tried`);
    return commit;
  } catch (e) {
    await rm(next, { recursive: true, force: true });
    if (!known) {
      await rm(place.dir, { recursive: true, force: true });
      await git(s, "update-ref", "-d", place.ref).catch(() => {});
    }
    throw e;
  } finally {
    await rm(tar, { force: true });
  }
}

/** Makes the Herdr home of a new test window: the everyday settings and keys, no welcome, and the
 *  layout Herdr writes on its first start, which the installer needs. */
async function prepareHome(s: Settings, place: Place, window: Window, version: string) {
  if (existsSync(join(place.home, "layouts", "main.json"))) return;
  await mkdir(place.home, { recursive: true });
  for (const file of ["settings.json", "keys.json"]) {
    const from = join(everydayHome(s.env, s.userHome), file);
    if (existsSync(from)) await cp(from, join(place.home, file));
  }
  const write = (file: string, value: unknown) => writeFile(join(place.home, file), json(value));
  await write("shared.json", { "frame.welcomed": "skipped" });
  // Else the start may count as an update, and What's new covers the window.
  await write("update-notes.json", { last_run: version, presented: [] });
  await openWindow(window.bin, window.env, place.log, s.opening);
  const main = join(place.home, "layouts", "main.json");
  if (!(await until(async () => existsSync(main), s.opening)))
    throw new Error("Herdr did not write layouts/main.json");
  await closeWindow(window.bin, window.env, s.platform, s.closing);
}

type Window = { bin: string; env: { [name: string]: string } };

/** Runs the branch's own installer; no window of this home is open, so it starts none. */
async function installMod(place: Place, env: Window["env"]) {
  const r = await run([process.execPath, join(place.code, "scripts", "install.ts")], {
    env,
    cwd: place.code,
  });
  if (r.code !== 0) throw new Error((r.err || r.out).slice(-500));
}

/** Opens the window with the bakers layout and a space for its tabs. */
async function showWindow(s: Settings, place: Place, { bin, env }: Window) {
  await openWindow(bin, env, place.log, s.opening);
  if (!(await hasSpace(bin, env)))
    await windowDo(bin, env, "space.new", JSON.stringify({ name: "home", folder: s.userHome }));
  let reason = "";
  const shown = await until(async () => {
    // Right after a start Herdr may still refuse.
    reason = await windowDo(bin, env, "layout.switch", "--name", "bakers").then(
      () => "",
      (e: Error) => e.message,
    );
    return (await windowStatus(bin, env))?.layout === "bakers";
  }, s.opening);
  if (!shown) throw new Error(`the bakers layout does not show${reason && `: ${reason}`}`);
}

/** Puts the new code in place and opens the window with it. */
async function replaceWindow(s: Settings, place: Place, tools: Tools, record: Record) {
  const window: Window = {
    bin: windowProgram(tools.herdr),
    env: tryEnv(s.env, place, tools),
  };
  const label = { branch: record.branch, commit: record.commit.slice(0, 7) };
  const steps: [string, () => Promise<void>][] = [
    ["close the old window", () => closeWindow(window.bin, window.env, s.platform, s.closing)],
    [
      "put the code in place",
      async () => {
        await rm(place.code, { recursive: true, force: true });
        await rename(`${place.code}.new`, place.code);
        await writeFile(place.record, json(record));
        await mkdir(place.bin, { recursive: true });
        await writeFile(join(place.bin, "bakers"), bakersWrapper(tools.bakers, s.env));
        await chmod(join(place.bin, "bakers"), 0o755);
      },
    ],
    ["prepare the Herdr home", () => prepareHome(s, place, window, tools.version)],
    ["install the mod", () => installMod(place, window.env)],
    ["label the window", () => addLabel(place.home, label)],
    ["show the window", () => showWindow(s, place, window)],
  ];
  for (const [step, act] of steps)
    try {
      await act();
    } catch (e) {
      throw new Error(
        `could not ${step}: ${(e as Error).message}\nHerdr's log: ${place.log}\nClean up with: ${closeCommand(record.branch)}`,
      );
    }
}

/** Opens the test window of a ticket's branch, or replaces it with the branch's newest commit. */
export async function open(wanted: string, options: Options = {}): Promise<void> {
  const s = settings(options);
  if (s.env.HC_SOCKET?.startsWith(`${tryRoot(s.userHome)}/`))
    throw new Error("this terminal belongs to a test window: use a terminal outside of it");
  const heads = await git(s, "ls-remote", "--heads", "origin");
  const branch = pickBranch(
    wanted,
    heads.split("\n").flatMap((line) => line.split("\trefs/heads/")[1] ?? []),
  );
  const place = placeOf(branch, s.env, s.userHome);
  const tools = await findTools(s.env, s.userHome);
  checkSockets(place);

  s.log(`fetching ${branch}`);
  const commit = await fetchCode(s, branch, place);
  s.log(`opening ${branch} @ ${commit.slice(0, 7)}`);
  await replaceWindow(s, place, tools, { branch, commit });
  s.log(`the test window shows ${branch} @ ${commit.slice(0, 7)}`);
  s.log("its tickets are real: a change made there is real");
  s.log(`close it with: ${closeCommand(branch)}`);
}

/** The branches with a test window: folders that try made and that belong to the branch they name. */
async function tried(s: Settings): Promise<string[]> {
  const root = tryRoot(s.userHome);
  const names = existsSync(root) ? await readdir(root) : [];
  const branches: string[] = [];
  for (const name of names.sort()) {
    const record = await recordOf(join(root, name, "try.json"));
    if (record && placeOf(record.branch, s.env, s.userHome).key === name)
      branches.push(record.branch);
  }
  return branches;
}

/** Closes a branch's test window and removes everything try made for it. */
export async function close(wanted: string, options: Options = {}): Promise<void> {
  const s = settings(options);
  const branches = await tried(s);
  if (branches.length === 0) throw new Error("no test window is there");
  let branch: string;
  try {
    branch = pickBranch(wanted, branches);
  } catch (e) {
    const list = branches.map((b) => `  ${b}`).join("\n");
    throw new Error(`${(e as Error).message}\nno test window for it; there are:\n${list}`);
  }
  const place = placeOf(branch, s.env, s.userHome);
  if (s.env.HC_SESSION === place.session || s.env.HC_SOCKET === place.socket)
    throw new Error("closing would end this terminal: use one outside the test window");
  const tools = { herdr: findHerdr(s.env, s.userHome), core: await findCore(s.env, s.userHome) };
  const env = tryEnv(s.env, place, tools);
  const tickets = await runTickets(tools.core, env);
  if (tickets.length > 0)
    throw new Error(
      `an agent works in this test window: ${tickets.join(", ")}. Wait for it or cancel the run, then close`,
    );
  await closeWindow(windowProgram(tools.herdr), env, s.platform, s.closing);
  await stopCore(tools.core, env);
  await git(s, "update-ref", "-d", place.ref).catch(() => {});
  await rm(place.coreState, { recursive: true, force: true, maxRetries: 3 });
  await rm(place.dir, { recursive: true, force: true, maxRetries: 3 });
  s.log(`closed the test window of ${branch} and removed its folders`);
}

const USAGE = `usage: bun run try <ticket|branch>           open a branch in a second Herdr
       bun run try --close <ticket|branch>   close it and remove its folders`;

if (import.meta.main) {
  const args = process.argv.slice(2);
  const closing = args[0] === "--close";
  const [wanted, ...rest] = closing ? args.slice(1) : args;
  if (!wanted || rest.length > 0 || wanted.startsWith("-")) {
    console.error(USAGE);
    process.exit(1);
  }
  try {
    await (closing ? close : open)(wanted);
  } catch (e) {
    console.error(`try: ${e instanceof Error ? e.message : e}`);
    process.exit(1);
  }
}
