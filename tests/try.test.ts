// `bun run try` with real git, tar and the branch's own installer; Herdr, herdr-core and the bakers
// CLI are stubs that log how they were called and answer as the real ones do (herdr-app 0.1.21,
// herdr-core 0.1.23). tests/e2e/try.e2e.test.ts runs it with the real ones.
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { close, open } from "../scripts/try";
import { placeOf } from "../scripts/try/place";
import { tempRoot } from "./e2e/herdr";

const ROOT = join(import.meta.dir, "..");
const BRANCH = "feat/herdrapp-6-a";
const OTHER = "feat/herdrapp-66-b";

/** A window runs while its home holds `.open`; `.stuck` keeps it from closing. */
const HERDR = `#!/bin/sh
echo "herdr-app $*|$HERDR_APP_HOME|$HC_SESSION|$HC_SOCKET" >> "$STUBS/log"
cd "$HERDR_APP_HOME" 2>/dev/null
case "$1" in
  --version) echo "herdr-app 0.1.21" ;;
  "") [ -f "$STUBS/no-start" ] && { echo "no display" >&2; exit 1; }
      mkdir -p layouts; [ -f layouts/main.json ] || cp "$STUBS/main.json" layouts/main.json
      [ -f layout ] || echo main > layout
      : > "$HC_SOCKET"; : > .open; while [ -f .open ]; do sleep 0.02; done ;;
  status) [ -f .open ] || { echo "herdr-app: no Herdr window at $PWD/herdr-app.sock" >&2; exit 2; }
      echo "{\\"layout\\":\\"$(cat layout)\\",\\"errors\\":[]}" ;;
  ls) if [ -f space ]; then echo '{"spaces":[{"name":"home","tabs":[]}]}'; else echo '{"spaces":[]}'; fi ;;
  do) case "$2" in
      window.close|app.quit) [ -f .stuck ] || rm -f .open ;;
      layout.switch) echo "$4" > layout ;;
      space.new) echo "$3" > space ;;
    esac; echo '{"ok":true}' ;;
esac
`;

/** Terminals are files <address> in terminals/<session>, holding what \`hc get\` answers. */
const HC = `#!/bin/sh
echo "hc $*|$HERDR_APP_HOME|$HC_SESSION|$HC_SOCKET" >> "$STUBS/log"
case "$1" in
  --version) echo "hc 0.1.23" ;;
  ls) printf '{"hidden_finished":0,"terminals":[{"address":"box/t1","state":"live"}'
      for t in $(ls "$STUBS/terminals/$HC_SESSION" 2>/dev/null); do printf ',{"address":"%s","state":"live"}' "$t"; done
      echo ']}' ;;
  get) cat "$STUBS/terminals/$HC_SESSION/$2" ;;
  server) rm -f "$HC_SOCKET"; echo '{"stopped":true}' ;;
esac
`;

const BAKERS = `#!/bin/sh
[ -f "$STUBS/signed-out" ] && { echo "not signed in" >&2; exit 3; }
echo '{"token":"t"}'
`;

let tmp = "";
let user = "";
let stubs = "";
let everyday = "";
let template = "";
let checkout = "";
let said: string[] = [];

function git(cwd: string, ...args: string[]) {
  const env = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };
  const r = Bun.spawnSync(["git", ...args], { cwd, env, stderr: "pipe" });
  if (r.exitCode !== 0) throw new Error(`git ${args.join(" ")}: ${r.stderr}`);
  return r.stdout.toString().trim();
}

/** The repository the branches are pushed from. */
const source = {
  git: (...args: string[]) => git(join(tmp || template, "source"), ...args),
  commit(message: string) {
    source.git("commit", "-q", "-m", message);
    return source.git("rev-parse", "HEAD");
  },
};

function stub(name: string, text: string) {
  writeFileSync(join(stubs, name), text);
  chmodSync(join(stubs, name), 0o755);
}

/** Commits on the branch, marked with a file of the mod, and pushes; returns the commit. */
function push(branch: string, mark: string, base = "main") {
  if (!source.git("branch", "--list", branch)) source.git("branch", branch, base);
  source.git("switch", "-q", branch);
  writeFileSync(join(tmp || template, "source/mods/bakers/mark.js"), `// ${mark}\n`);
  source.git("add", "-A");
  const sha = source.commit(mark);
  source.git("push", "-q", "origin", branch);
  return sha;
}

const env = (more: Record<string, string | undefined> = {}) => ({
  PATH: `${stubs}:${dirname(process.execPath)}:/usr/bin:/bin`,
  HOME: user,
  STUBS: stubs,
  HERDR_APP_HOME: everyday,
  HC_SESSION: "everyday",
  HC_SOCKET: join(user, "everyday.sock"),
  ...more,
});
const options = (more: Record<string, string | undefined> = {}) => ({
  repo: checkout,
  env: env(more),
  userHome: user,
  platform: "linux" as const,
  log: (line: string) => void said.push(line),
  timeoutMs: 3000,
  pollMs: 10,
});
const place = (branch = BRANCH) => placeOf(branch, {}, user);
const json = (path: string) => JSON.parse(readFileSync(path, "utf8"));
const calls = () => {
  const file = join(stubs, "log");
  return existsSync(file) ? readFileSync(file, "utf8").trim().split("\n") : [];
};
const mark = (branch = BRANCH) =>
  readFileSync(join(place(branch).home, "mods/bakers/mark.js"), "utf8").trim();
const isOpen = (home: string) => existsSync(join(home, ".open"));
const work = (home: string) =>
  json(join(home, "layouts/bakers.json")).children.find((c: any) => c.id === "work").children;

/** A hash of every file below `dir`. */
function hash(dir: string) {
  const h = createHash("sha256");
  const names = readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => join(e.parentPath, e.name))
    .sort();
  for (const name of names) h.update(name).update(readFileSync(name));
  return h.digest("hex");
}

beforeAll(() => {
  template = mkdtempSync(join(tempRoot(), "try-git-"));
  git(template, "init", "-q", "--bare", "-b", "main", "origin.git");
  git(template, "init", "-q", "-b", "main", "source");
  source.git("config", "user.name", "Test");
  source.git("config", "user.email", "test@example.invalid");
  source.git("config", "commit.gpgsign", "false");
  // Relative, so that a copy pushes to and fetches from the copy beside it.
  source.git("remote", "add", "origin", "../origin.git");
  for (const path of ["mods/bakers", "scripts/install.ts", "scripts/layout.js"])
    cpSync(join(ROOT, path), join(template, "source", path), { recursive: true });
  source.git("add", "-A");
  source.commit("the mod");
  source.git("push", "-q", "origin", "main");
  push(BRANCH, "one");
  push(OTHER, "other");
  git(template, "clone", "-q", "origin.git", "checkout");
  git(join(template, "checkout"), "remote", "set-url", "origin", "../origin.git");
});

afterAll(() => rmSync(template, { recursive: true, force: true }));

beforeEach(() => {
  tmp = mkdtempSync(join(tempRoot(), "try-"));
  user = join(tmp, "u");
  stubs = join(tmp, "stubs");
  everyday = join(user, ".config/herdr-app");
  checkout = join(tmp, "checkout");
  said = [];
  mkdirSync(stubs);
  mkdirSync(join(everyday, "layouts"), { recursive: true });
  writeFileSync(join(everyday, "settings.json"), '{"theme":"mine"}');
  writeFileSync(join(everyday, "keys.json"), '{"global":{"cmd-b":"mine"}}');
  writeFileSync(join(everyday, ".open"), "");
  stub("herdr-app", HERDR);
  stub("herdr-core", HC);
  stub("bakers", BAKERS);
  cpSync(join(ROOT, "tests/fixtures/herdr-main-0.1.21.json"), join(stubs, "main.json"));

  // Copied, as making them takes longer than most tests.
  for (const repo of ["origin.git", "source", "checkout"])
    cpSync(join(template, repo), join(tmp, repo), { recursive: true });
});

afterEach(() => {
  // A stub window ends when its home is gone.
  rmSync(tmp, { recursive: true, force: true });
  tmp = "";
});

test("opens a ticket's branch: its own mod, the bakers layout with the label, shown", async () => {
  await open("HERDRAPP-6", options());
  const p = place();
  const commit = source.git("rev-parse", BRANCH);
  expect(mark()).toBe("// one");
  expect(json(p.record)).toEqual({ branch: BRANCH, commit });
  expect(work(p.home).at(-1).content.props).toEqual({ branch: BRANCH, commit: commit.slice(0, 7) });
  expect(isOpen(p.home)).toBe(true);
  expect(readFileSync(join(p.home, "layout"), "utf8").trim()).toBe("bakers");
  expect(json(join(p.home, "space")).folder).toBe(user);
  const log = calls().filter((c) => c.includes(p.home));
  const last = (call: string) => log.map((c) => c.startsWith(call)).lastIndexOf(true);
  expect(last("herdr-app do layout.switch")).toBeGreaterThan(last("herdr-app |"));
  const out = said.join("\n");
  expect(out).toContain(BRANCH);
  expect(out).toContain(commit.slice(0, 7));
  expect(out).toContain(`bun run try --close ${BRANCH}`);
  expect(out).toMatch(/tickets are real/);
});

test("starts without the welcome and without news of an update", async () => {
  await open(BRANCH, options());
  expect(json(join(place().home, "shared.json"))).toEqual({ "frame.welcomed": "skipped" });
  expect(json(join(place().home, "update-notes.json"))).toEqual({
    last_run: "0.1.21",
    presented: [],
  });
});

test("the bakers CLI of the test window is the wrapper around the developer's own", async () => {
  await open(BRANCH, options());
  const wrapper = readFileSync(join(place().bin, "bakers"), "utf8");
  expect(wrapper).toContain(join(stubs, "bakers"));
  expect(wrapper).toContain("HC_SESSION='everyday'");
});

test("leaves the checkout alone", async () => {
  git(checkout, "switch", "-q", BRANCH);
  writeFileSync(join(checkout, "mods/bakers/main.js"), "// my edit\n");
  const state = () => [
    git(checkout, "rev-parse", "HEAD", "--abbrev-ref", "HEAD"),
    git(checkout, "status", "--porcelain"),
    git(checkout, "worktree", "list"),
    git(checkout, "for-each-ref", "refs/heads", "refs/remotes", "refs/tags"),
    readFileSync(join(checkout, "mods/bakers/main.js"), "utf8"),
    existsSync(join(checkout, ".git/FETCH_HEAD")),
  ];
  const before = state();
  push(BRANCH, "two");
  await open(BRANCH, options());
  expect(mark()).toBe("// two");
  expect(state()).toEqual(before);
});

test("leaves the everyday Herdr alone", async () => {
  const before = hash(everyday);
  await open(BRANCH, options());
  await open(BRANCH, options());
  await close(BRANCH, options());
  expect(hash(everyday)).toBe(before);
  const own = place();
  // Only the versions are asked outside the test window's home and core.
  const outside = calls().filter(
    (c) => !c.endsWith(`|${own.home}|${own.session}|${own.socket}`) && !c.includes(" --version|"),
  );
  expect(outside).toEqual([]);
});

test("a new home takes the everyday settings and keys, a second run keeps its own", async () => {
  await open(BRANCH, options());
  const { home } = place();
  expect(json(join(home, "settings.json"))).toEqual({ theme: "mine" });
  expect(json(join(home, "keys.json")).global["cmd-b"]).toBe("mine");
  writeFileSync(join(home, "settings.json"), '{"theme":"changed"}');
  writeFileSync(join(home, "shared.json"), '{"bakers.project":"p"}');
  await open(BRANCH, options());
  expect(json(join(home, "settings.json"))).toEqual({ theme: "changed" });
  expect(json(join(home, "shared.json"))).toEqual({ "bakers.project": "p" });
});

test("a developer without everyday settings gets Herdr's own", async () => {
  rmSync(join(everyday, "settings.json"));
  rmSync(join(everyday, "keys.json"));
  await open(BRANCH, options());
  expect(isOpen(place().home)).toBe(true);
});

const nothing = () => expect(existsSync(join(user, ".herdr-try"))).toBe(false);

test.each([
  ["no branch", "HERDRAPP-7", () => {}, /no branch carries HERDRAPP-7/],
  [
    "several",
    "HERDRAPP-6",
    () => push("fix/herdrapp-6-c", "c"),
    /feat\/herdrapp-6-a\n.*fix\/herdrapp-6-c/,
  ],
  ["no Herdr", BRANCH, () => rmSync(join(stubs, "herdr-app")), /herdr-app/],
  ["no herdr-core", BRANCH, () => rmSync(join(stubs, "herdr-core")), /herdr-core/],
  ["another hc", BRANCH, () => stub("herdr-core", "#!/bin/sh\necho herbstluftwm\n"), /herdr-core/],
  ["no bakers", BRANCH, () => rmSync(join(stubs, "bakers")), /bakers CLI/],
  ["signed out", BRANCH, () => writeFileSync(join(stubs, "signed-out"), ""), /bakers auth login/],
])("%s: a message, and nothing is written", async (_name, wanted, given, message) => {
  given();
  await expect(open(wanted, options())).rejects.toThrow(message);
  nothing();
  expect(git(checkout, "for-each-ref", "refs/herdr-try")).toBe("");
});

test("a home too deep for sockets: a message, and nothing is written", async () => {
  const deep = join(tmp, "d".repeat(60));
  mkdirSync(deep);
  await expect(open(BRANCH, { ...options(), userHome: deep })).rejects.toThrow(/103 bytes/);
  expect(readdirSync(deep)).toEqual([]);
});

test("only macOS and Linux", async () => {
  await expect(open(BRANCH, { ...options(), platform: "win32" })).rejects.toThrow(
    /macOS and Linux/,
  );
  nothing();
});

test("a branch without the installer leaves nothing behind", async () => {
  source.git("switch", "-q", BRANCH);
  source.git("rm", "-q", "scripts/install.ts");
  source.commit("no installer");
  source.git("push", "-q", "origin", BRANCH);
  await expect(open(BRANCH, options())).rejects.toThrow(/scripts\/install\.ts/);
  expect(existsSync(place().dir)).toBe(false);
  expect(git(checkout, "for-each-ref", "refs/herdr-try")).toBe("");
});

test.each([
  [
    "a fetch that fails",
    () =>
      stub(
        "git",
        `#!/bin/sh\n[ "$1" = fetch ] && { echo offline >&2; exit 128; }\nexec /usr/bin/git "$@"\n`,
      ),
    /offline/,
  ],
  [
    "a branch that lost its installer",
    () => {
      source.git("switch", "-q", BRANCH);
      source.git("rm", "-q", "scripts/install.ts");
      source.commit("no installer");
      source.git("push", "-q", "origin", BRANCH);
    },
    /scripts\/install\.ts/,
  ],
])("%s on a second run leaves the running window", async (_name, given, message) => {
  await open(BRANCH, options());
  const before = [hash(place().code), json(place().record)];
  given();
  const from = calls().length;
  await expect(open(BRANCH, options())).rejects.toThrow(message);
  expect(isOpen(place().home)).toBe(true);
  expect(
    calls()
      .slice(from)
      .filter((c) => c.includes("window.close")),
  ).toEqual([]);
  expect([hash(place().code), json(place().record)]).toEqual(before);
  expect(readdirSync(place().dir).filter((n) => n.startsWith("code."))).toEqual([]);
});

test("a second run takes the newest commit and leaves another branch's window alone", async () => {
  await open(BRANCH, options());
  await open(OTHER, options());
  const other = hash(place(OTHER).dir);
  const commit = push(BRANCH, "two");
  await open(BRANCH, options());
  expect(mark()).toBe("// two");
  expect(json(place().record).commit).toBe(commit);
  const bars = work(place().home).filter((c: any) => c.id === "bakers-try");
  expect(bars.map((b: any) => b.content.props.commit)).toEqual([commit.slice(0, 7)]);
  expect(isOpen(place().home)).toBe(true);
  expect(hash(place(OTHER).dir)).toBe(other);
  expect(isOpen(place(OTHER).home)).toBe(true);
});

test("a rewritten branch is taken, too", async () => {
  await open(BRANCH, options());
  source.git("switch", "-q", BRANCH);
  source.git("reset", "-q", "--hard", "main");
  writeFileSync(join(tmp, "source/mods/bakers/mark.js"), "// rebased\n");
  source.git("add", "-A");
  source.commit("rebased");
  source.git("push", "-q", "--force", "origin", BRANCH);
  await open(BRANCH, options());
  expect(mark()).toBe("// rebased");
});

test("a window that does not start names the step, the log and how to clean up", async () => {
  writeFileSync(join(stubs, "no-start"), "");
  const failed = open(BRANCH, options());
  await expect(failed).rejects.toThrow(/no display/);
  await expect(failed).rejects.toThrow(place().log);
  await expect(failed).rejects.toThrow(`bun run try --close ${BRANCH}`);
  rmSync(join(stubs, "no-start"));
  await close(BRANCH, options());
  expect(existsSync(place().dir)).toBe(false);
});

test("a folder that try did not make is neither used nor removed", async () => {
  mkdirSync(place().dir, { recursive: true });
  writeFileSync(join(place().dir, "mine"), "");
  await expect(open(BRANCH, options())).rejects.toThrow(place().dir);
  await expect(close(BRANCH, options())).rejects.toThrow(/no test window/);
  expect(readdirSync(place().dir)).toEqual(["mine"]);
});

test("a record that names another folder's branch removes nothing", async () => {
  await open(BRANCH, options());
  writeFileSync(place().record, JSON.stringify({ branch: OTHER, commit: "x" }));
  await expect(close(OTHER, options())).rejects.toThrow(/no test window/);
  expect(isOpen(place().home)).toBe(true);
});

test("open refuses in a terminal of a test window", async () => {
  await open(BRANCH, options());
  const inside = { HC_SESSION: place().session, HC_SOCKET: place().socket };
  await expect(open(OTHER, options(inside))).rejects.toThrow(/terminal outside/);
  expect(existsSync(place(OTHER).dir)).toBe(false);
});

test("close removes what try made, also when the branch is gone, and nothing else", async () => {
  await open(BRANCH, options());
  await open(OTHER, options());
  const p = place();
  mkdirSync(p.coreState, { recursive: true });
  mkdirSync(join(user, ".local/state/herdr-core/default"), { recursive: true });
  source.git("push", "-q", "origin", "--delete", BRANCH);
  const from = calls().length;
  await close("HERDRAPP-6", options());
  expect(existsSync(p.dir)).toBe(false);
  expect(readdirSync(join(user, ".local/state/herdr-core"))).toEqual(["default"]);
  expect(git(checkout, "for-each-ref", "--format=%(refname)", "refs/herdr-try")).toBe(
    place(OTHER).ref,
  );
  expect(
    calls()
      .slice(from)
      .filter((c) => c.startsWith("hc server")),
  ).toEqual([`hc server stop|${p.home}|${p.session}|${p.socket}`]);
  expect(isOpen(place(OTHER).home)).toBe(true);
  expect(isOpen(everyday)).toBe(true);
});

test("close quits with app.quit on macOS", async () => {
  await open(BRANCH, options());
  await close(BRANCH, { ...options(), platform: "darwin" });
  expect(calls().filter((c) => c.startsWith("herdr-app do app.quit"))).toHaveLength(1);
});

test("close refuses in a terminal of that same window", async () => {
  await open(BRANCH, options());
  await expect(close(BRANCH, options({ HC_SESSION: place().session }))).rejects.toThrow(
    /this terminal/,
  );
  expect(isOpen(place().home)).toBe(true);
});

test("close refuses while an agent's run lives in the test window's core", async () => {
  await open(BRANCH, options());
  const terminals = join(stubs, "terminals", place().session);
  mkdirSync(terminals, { recursive: true });
  writeFileSync(join(terminals, "t1"), '{"address":"t1","labels":{}}');
  writeFileSync(join(terminals, "t2"), '{"address":"t2","labels":{"bakers.ticket":"SHOP-41"}}');
  await expect(close(BRANCH, options())).rejects.toThrow(/SHOP-41/);
  expect(isOpen(place().home)).toBe(true);
  // A plain shell alone does not hold it.
  rmSync(join(terminals, "t2"));
  await close(BRANCH, options());
  expect(existsSync(place().dir)).toBe(false);
});

test("a window that stays open is an error, and nothing is removed", async () => {
  await open(BRANCH, options());
  writeFileSync(join(place().home, ".stuck"), "");
  await expect(close(BRANCH, { ...options(), timeoutMs: 100 })).rejects.toThrow(/quit it/);
  expect(isOpen(place().home)).toBe(true);
  expect(existsSync(place().record)).toBe(true);
});

test("close without a match names the test windows there are", async () => {
  await expect(close("HERDRAPP-9", options())).rejects.toThrow(/no test window/);
  await open(BRANCH, options());
  await expect(close("HERDRAPP-9", options())).rejects.toThrow(BRANCH);
});

test.each([[[]], [["--open", "x"]], [["--close"]], [["a", "b"]], [["-h"]]])(
  "usage on stderr and exit 1: %p",
  (args) => {
    const r = Bun.spawnSync([process.execPath, join(ROOT, "scripts/try.ts"), ...args], {
      env: env(),
      stderr: "pipe",
    });
    expect(r.exitCode).toBe(1);
    expect(r.stderr.toString()).toContain("bun run try --close <ticket|branch>");
    nothing();
  },
);

test("a refusal goes to stderr, with exit 1", () => {
  const r = Bun.spawnSync([process.execPath, join(ROOT, "scripts/try.ts"), "--close", "X-1"], {
    env: env(),
    stderr: "pipe",
  });
  expect(r.exitCode).toBe(1);
  expect(r.stderr.toString()).toMatch(/^try: /);
});
