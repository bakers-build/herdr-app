// `bun run try` with real Herdr windows and cores: the run's own window plays the everyday Herdr,
// and the test windows of two branches open, are replaced and close beside it. Runs only from
// tests/e2e/run.ts, as app.e2e.test.ts does. `origin` is made from the checkout's files, since CI's
// clone is shallow and its remote is not the test's to push to.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { type Place, placeOf } from "../../scripts/try/place";
import {
  herdrCli,
  layoutName,
  readShared,
  statusErrors,
  tempRoot,
  waitFor,
  xdotool,
} from "./herdr";

const EVERYDAY = process.env.BAKERS_E2E_HOME ?? "";
const PID = Number(process.env.BAKERS_E2E_PID);
const BIN = process.env.HERDR_APP ?? "herdr-app";
const HC = process.env.BAKERS_E2E_HC ?? "hc";
const env = process.env;
const ROOT = join(import.meta.dir, "../..");
/** For a look at the bar; the folder exists only where someone made it. */
const PICTURES = join(ROOT, "assets-ai/HERDRAPP-67");

const FIRST = "feat/herdrapp-900-first";
const SECOND = "feat/herdrapp-901-second";
const place = (branch: string) => placeOf(branch, env, env.HOME ?? "");
const windowEnv = (p: Place) => ({
  ...env,
  HERDR_APP_HOME: p.home,
  HC_SESSION: p.session,
  HC_SOCKET: p.socket,
});
const status = (p: Place) => herdrCli(BIN, windowEnv(p), "status");

let tmp = "";
let shell = "";
let everyday = "";

function command(cwd: string, ...cmd: string[]) {
  const r = Bun.spawnSync(cmd, { cwd, env, stderr: "pipe" });
  return {
    code: r.exitCode ?? 1,
    out: r.stdout.toString().trim(),
    err: r.stderr.toString().trim(),
  };
}
function git(cwd: string, ...args: string[]) {
  const r = command(cwd, "git", ...args);
  if (r.code !== 0) throw new Error(`git ${args.join(" ")}: ${r.err}`);
  return r.out;
}
/** The command as a developer runs it, in a clone of `origin`. */
const tryIt = (...args: string[]) =>
  command(join(tmp, "checkout"), process.execPath, "scripts/try.ts", ...args);

function push(branch: string, mark: string) {
  const source = join(tmp, "source");
  git(source, "switch", "-q", "-C", branch);
  writeFileSync(join(source, "mods/bakers/mark.js"), `// ${mark}\n`);
  git(source, "add", "-A");
  git(source, "commit", "-q", "-m", mark);
  git(source, "push", "-q", "origin", branch);
  return git(source, "rev-parse", "HEAD").slice(0, 7);
}

/** What `try` must not touch in the everyday home. */
function hash() {
  const h = createHash("sha256");
  for (const name of ["mods", "layouts", "keys.json", "settings.json"]) {
    const path = join(EVERYDAY, name);
    if (!existsSync(path)) continue;
    const files = statSync(path).isDirectory()
      ? readdirSync(path, { recursive: true, withFileTypes: true })
          .filter((e) => e.isFile())
          .map((e) => join(e.parentPath, e.name))
          .sort()
      : [path];
    for (const file of files) h.update(file).update(readFileSync(file));
  }
  return h.digest("hex");
}

/** The everyday window is the process it was, its files are the same and its shell lives. */
function everydayUntouched() {
  expect(() => process.kill(PID, 0)).not.toThrow();
  expect(herdrCli(BIN, env, "status").code).toBe(0);
  expect(herdrCli(HC, env, "get", shell, "--json").json?.state).toBe("live");
  expect(hash()).toBe(everyday);
}

/** The window shows the bakers layout without an error, under the title the label sets. */
async function shows(p: Place, branch: string, commit: string) {
  const s = status(p).json;
  expect(layoutName(s)).toBe("bakers");
  expect(statusErrors(s)).toEqual([]);
  expect(s.overlays).toEqual([]);
  if (process.platform !== "linux") return;
  await waitFor(
    async () => (xdotool("search", "--name", `^Herdr try: ${branch} @ ${commit}$`) ? true : null),
    10_000,
    `a window titled with ${branch} @ ${commit}`,
  );
}

describe.skipIf(!EVERYDAY)("bun run try beside the everyday Herdr", () => {
  beforeAll(() => {
    tmp = mkdtempSync(join(tempRoot(), "try-e2e-"));
    const source = join(tmp, "source");
    for (const file of git(ROOT, "ls-files", "-z").split("\0").filter(Boolean)) {
      if (!existsSync(join(ROOT, file))) continue;
      mkdirSync(dirname(join(source, file)), { recursive: true });
      copyFileSync(join(ROOT, file), join(source, file));
    }
    git(tmp, "init", "-q", "--bare", "-b", "main", "origin.git");
    git(source, "init", "-q", "-b", "main");
    git(source, "config", "user.name", "Test");
    git(source, "config", "user.email", "test@example.invalid");
    git(source, "remote", "add", "origin", join(tmp, "origin.git"));
    git(source, "add", "-A");
    git(source, "commit", "-q", "-m", "the checkout");
    git(source, "push", "-q", "origin", "main");
    git(tmp, "clone", "-q", join(tmp, "origin.git"), "checkout");
    const args = ["run", "--json", "--bg", "--no-parent", "--", "sleep", "600"];
    shell = herdrCli(HC, env, ...args).json?.address;
    everyday = hash();
  });

  afterAll(() => {
    for (const branch of [FIRST, SECOND])
      if (existsSync(place(branch).dir)) console.error(tryIt("--close", branch).err);
    if (shell) herdrCli(HC, env, "kill", shell);
    rmSync(tmp, { recursive: true, force: true });
  });

  test("a ticket's branch opens in a window of its own, signed in to bakers", async () => {
    const commit = push(FIRST, "one");
    const r = tryIt("HERDRAPP-900");
    expect(r).toMatchObject({ code: 0, err: "" });
    const p = place(FIRST);
    await shows(p, FIRST, commit);
    await waitFor(
      async () =>
        typeof (readShared(p.home)["bakers.myRuns"] as any)?.updated === "number" ? true : null,
      60_000,
      "the test window to read tickets",
    );
    if (existsSync(PICTURES))
      herdrCli(BIN, windowEnv(p), "shot", join(PICTURES, "test-window.png"));
    everydayUntouched();
  });

  test("a new commit replaces only that branch's window", async () => {
    const other = push(SECOND, "other");
    expect(tryIt(SECOND)).toMatchObject({ code: 0, err: "" });
    const commit = push(FIRST, "two");
    expect(tryIt("HERDRAPP-900")).toMatchObject({ code: 0, err: "" });
    const mark = readFileSync(join(place(FIRST).home, "mods/bakers/mark.js"), "utf8");
    expect(mark).toBe("// two\n");
    await shows(place(FIRST), FIRST, commit);
    await shows(place(SECOND), SECOND, other);
    everydayUntouched();
  });

  test("close removes one test window; the other and the everyday one live", async () => {
    const p = place(FIRST);
    const ownCore = existsSync(p.coreState);
    expect(tryIt("--close", "HERDRAPP-900")).toMatchObject({ code: 0, err: "" });
    everydayUntouched();
    expect(status(place(SECOND)).code).toBe(0);
    expect(status(p).code).not.toBe(0);
    expect(existsSync(p.dir)).toBe(false);
    expect([ownCore, existsSync(p.coreState)]).toEqual([true, false]);
  });
});
