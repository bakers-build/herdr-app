// Takes real screenshots of the running Herdr before and after the branch's change, without a
// person or a screen: builds the image tests/shots/Dockerfile, runs tests/shots/run.ts in it and
// writes the website to assets-ai/<TICKET>/shots/site (never committed). Before is the merge base
// with origin/next, after is HEAD. A failed run leaves the old site as it was.
// Needs Docker, Git, tar and Node: plain Node, as the runner has no Bun.
//   npm run shots
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { renderSite, shotsDir, ticketOf, UI_PATHS } from "./site.js";

const IMAGE = "herdr-shots";
const SOCKET = "/var/run/docker.sock";
/** Not the UI, but it decides what the pictures show. */
const SCENES = "tests/shots";
const SIZE = { width: 1440, height: 900 };

/** @typedef {(cmd: string, args: string[], opts?: object) => { code: number, out: string }} Run */

/** The Docker arguments that hand on the certificate authority of a run's VM, where there is one. */
function authority() {
  const ca = process.env.NODE_EXTRA_CA_CERTS;
  if (!ca || !existsSync(ca)) return { build: [], run: [] };
  return {
    build: ["--secret", `id=ca,src=${ca}`],
    run: ["-v", `${ca}:/ca.pem:ro`, "-e", "NODE_EXTRA_CA_CERTS=/ca.pem"],
  };
}

/** The user and the Docker group of this machine, so that no file belongs to root. */
function user(/** @type {Run} */ run) {
  const gid = run("stat", ["-c", "%g", SOCKET]).out.trim();
  const { getuid, getgid } = process;
  const me = getuid && getgid ? ["-u", `${getuid()}:${getgid()}`] : [];
  return gid ? [...me, "--group-add", gid] : me;
}

/** The arguments that keep the pinned Herdr's downloads on this machine, where scripts/check/herdr-check.ts
 *  keeps them too; made here, or Docker would make the folder as root. */
function builds() {
  const { HERDR_BUILDS, XDG_CACHE_HOME } = process.env;
  const dir = HERDR_BUILDS || join(XDG_CACHE_HOME || join(homedir(), ".cache"), "herdr-bakers");
  mkdirSync(dir, { recursive: true });
  return ["-v", `${dir}:${dir}`, "-e", `HERDR_BUILDS=${dir}`];
}

/** xvfb-run folds stderr into stdout; past it on 9, so progress shows and stdout holds the reason. */
const XVFB = 'exec xvfb-run -a -s "$0" sh -c \'exec "$@" 2>&9\' sh "$@" 9>&2';

/** @param {{ root: string, run: Run, before: string, out: string, ticket: string }} o */
function shoot({ root, run, before, out, ticket }) {
  const ca = authority();
  const built = run("docker", ["build", "-q", ...ca.build, "-t", IMAGE, join(root, "tests/shots")]);
  if (built.code !== 0) throw new Error(`docker build failed (${built.code})`);
  const screen = `-screen 0 ${SIZE.width}x${SIZE.height}x24`;
  const args = [
    ["run", "--rm", "--init", "--network", "host", ...user(run), ...ca.run, "-e", "HOME=/tmp"],
    builds(),
    ["-v", `${SOCKET}:${SOCKET}`, "-v", `${root}:${root}`, "-w", root, IMAGE],
    ["sh", "-c", XVFB, screen, "bun", "tests/shots/run.ts", before, root, out, ticket],
  ];
  const shot = run("docker", args.flat());
  if (shot.code === 0) return;
  const last = shot.out
    .trim()
    .split("\n")
    .at(-1)
    ?.replace(/^shots: /, "");
  throw new Error(last || `the container ended with ${shot.code}`);
}

/** Puts the new site in the place of the old one, which returns when that fails. */
export function replaceSite(
  /** @type {string} */ next,
  /** @type {string} */ site,
  /** @type {string} */ old,
) {
  const had = existsSync(site);
  if (had) renameSync(site, old);
  try {
    renameSync(next, site);
  } catch (e) {
    if (had) renameSync(old, site);
    throw e;
  }
}

/**
 * Takes the shots and returns the folder of the website.
 * @param {{ root: string, run: Run, now: () => Date }} o
 */
export function take({ root, run, now }) {
  const need = (/** @type {string} */ cmd, /** @type {string[]} */ ...args) => {
    const r = run(cmd, args);
    if (r.code !== 0) throw new Error(`${cmd} ${args.join(" ")} failed (${r.code})`);
    return r.out;
  };
  const ticket = ticketOf(need("git", "rev-parse", "--abbrev-ref", "HEAD").trim());
  const changed = need("git", "status", "--porcelain", "-uall", "--", ...UI_PATHS, SCENES)
    .split("\n")
    .filter(Boolean)
    .map((line) => line.slice(3));
  if (changed.length > 0) throw new Error(`commit the UI first: ${changed.join(", ")}`);
  const before = need("git", "merge-base", "origin/next", "HEAD").trim();
  const after = need("git", "rev-parse", "HEAD").trim();

  const dir = shotsDir(root, ticket);
  const [site, next, old, tree] = ["site", "site.next", "site.old", "before"].map((n) =>
    join(dir, n),
  );
  const tar = `${tree}.tar`;
  // Also what a run that was killed left behind.
  const clean = () => {
    for (const path of [next, old, tree, tar]) rmSync(path, { recursive: true, force: true });
  };
  clean();
  for (const path of [next, tree]) mkdirSync(path, { recursive: true });
  try {
    need("git", "archive", "--format=tar", "-o", tar, before);
    need("tar", "-xf", tar, "-C", tree);
    shoot({ root, run, before: tree, out: next, ticket });
    const list = join(next, "scenes.json");
    const scenes = JSON.parse(readFileSync(list, "utf8"));
    rmSync(list);
    const manifest = { ticket, before, after, taken: now().toISOString(), ...SIZE, scenes };
    writeFileSync(join(next, "shots.json"), `${JSON.stringify(manifest, null, 2)}\n`);
    writeFileSync(join(next, "index.html"), renderSite(manifest));
    replaceSite(next, site, old);
    return site;
  } finally {
    clean();
  }
}

/** Runs a command; what it says on stderr shows at once, as the shots take minutes. */
function command(/** @type {string} */ cmd, /** @type {string[]} */ args) {
  const r = spawnSync(cmd, args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
    maxBuffer: 64 * 1024 * 1024,
  });
  if (r.error) throw new Error(`${cmd}: ${r.error.message}`);
  return { code: r.status ?? 1, out: r.stdout };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const root = command("git", ["rev-parse", "--show-toplevel"]).out.trim();
    const site = take({ root, run: command, now: () => new Date() });
    /** @type {import("./site.js").Manifest} */
    const { scenes } = JSON.parse(readFileSync(join(site, "shots.json"), "utf8"));
    const changed = scenes.filter((s) => s.changed).map((s) => s.name);
    for (const s of scenes)
      for (const file of [s.before, s.after]) if (file) console.log(join(site, file));
    console.log(`Changed: ${changed.join(", ") || "no view"}`);
    console.log("Open every picture, then: npm run shots:serve");
  } catch (e) {
    console.error(`shots: ${/** @type {Error} */ (e).message}`);
    process.exitCode = 1;
  }
}
