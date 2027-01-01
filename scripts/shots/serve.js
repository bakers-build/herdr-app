// Serves the shots of the checked-out branch's ticket on 127.0.0.1, and nothing else. It runs in
// the ticket's VM; the run shares it (`ports_up shots`) and <ticket url>/link/shots leads there.
// Plain Node: the runner has no Bun.
//   node scripts/shots/serve.js           starts the server, or finds the running one; prints its address
//   node scripts/shots/serve.js --stop    ends it; none running is fine
//   node scripts/shots/serve.js --listen  the server itself (the first form starts it)
import { execFileSync, spawn } from "node:child_process";
import { closeSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { shotsDir, ticketOf, UI_PATHS } from "./site.js";

/** Fixed, so a restarted server is found again: .bakers/links/shots.sh prints the same port. */
const PORT = 18090;
const HOST = "127.0.0.1";
const GIVE_UP_MS = 10_000;

const git = (/** @type {string} */ root, /** @type {string[]} */ ...args) =>
  execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

/** The ticket of a site folder: assets-ai/<TICKET>/shots/site. */
const ticketAt = (/** @type {string} */ site) => basename(dirname(dirname(site)));

/** @returns {import("./site.js").Manifest | null} */
function manifest(/** @type {string} */ site) {
  try {
    return JSON.parse(readFileSync(join(site, "shots.json"), "utf8"));
  } catch {
    return null;
  }
}

/** Why the shots must not be shown as the current UI; null when they may. */
export function staleReason(/** @type {string} */ root, /** @type {string} */ site) {
  const m = manifest(site);
  if (!m) return `no shots for ${ticketAt(site)}: run npm run shots`;
  const short = m.after.slice(0, 7);
  try {
    if (!git(root, "diff", "--name-only", m.after, "HEAD", "--", ...UI_PATHS).trim()) return null;
    return `the UI changed since the shots (${short}): run npm run shots`;
  } catch {
    return `the shots are of a commit this branch does not have (${short}): run npm run shots`;
  }
}

/** The file a request path names, or null; only the page and the manifest's pictures count. */
function fileOf(/** @type {string} */ path, /** @type {string} */ site) {
  if (path === "/") return "index.html";
  const pictures = (manifest(site)?.scenes ?? []).flatMap((s) => [s.board, s.before, s.after]);
  const name = path.slice(1);
  return /^[a-z0-9-]+\.png$/.test(name) && pictures.includes(name) ? name : null;
}

/**
 * Answers the page and its pictures. The path is compared as it was sent, never resolved.
 * @param {string} root
 * @param {string} site
 * @returns {import("node:http").RequestListener}
 */
export function handler(root, site) {
  return (req, res) => {
    const answer = (
      /** @type {number} */ code,
      /** @type {string | Buffer} */ body,
      type = "text/plain; charset=utf-8",
    ) => {
      res.writeHead(code, {
        "Content-Type": type,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "X-Robots-Tag": "noindex",
        "X-Shots": ticketAt(site),
      });
      res.end(req.method === "HEAD" ? undefined : body);
    };
    if (req.method !== "GET" && req.method !== "HEAD") return answer(405, "only GET\n");
    const file = fileOf((req.url ?? "").split("?")[0], site);
    if (!file) return answer(404, "not found\n");
    const reason = staleReason(root, site);
    if (reason) return answer(410, `${reason}\n`);
    try {
      const type = file.endsWith(".png") ? "image/png" : "text/html; charset=utf-8";
      return answer(200, readFileSync(join(site, file)), type);
    } catch {
      return answer(404, "not found\n");
    }
  };
}

/**
 * What answers on the port: the ticket of a shots server, "" for anything else, null for nothing.
 * @returns {Promise<string | null>}
 */
async function answering(/** @type {number} */ port) {
  try {
    const r = await fetch(`http://${HOST}:${port}/`, {
      method: "HEAD",
      signal: AbortSignal.timeout(2000),
    });
    return r.headers.get("x-shots") ?? "";
  } catch (e) {
    const cause = /** @type {any} */ (e).cause?.code;
    return cause === "ECONNREFUSED" ? null : "";
  }
}

/** @param {number} port @param {string} other */
const taken = (port, other) =>
  new Error(`port ${port} is taken by ${other ? `the shots of ${other}` : "another process"}`);

/** @typedef {{ root: string, dir: string, ticket: string, port: number }} Place */

/** Starts the server detached, so it outlives the run, unless it already answers. */
async function start(/** @type {Place} */ at) {
  const reason = staleReason(at.root, join(at.dir, "site"));
  if (reason) throw new Error(reason);
  const before = await answering(at.port);
  if (before === at.ticket) return;
  if (before !== null) throw taken(at.port, before);
  const log = openSync(join(at.dir, "server.log"), "w");
  // The ports addon finds the server by its command line and by its folder, the repository.
  const child = spawn(process.execPath, [fileURLToPath(import.meta.url), "--listen"], {
    cwd: at.root,
    detached: true,
    stdio: ["ignore", log, log],
  });
  child.unref();
  closeSync(log);
  const until = Date.now() + GIVE_UP_MS;
  while (Date.now() < until) {
    if ((await answering(at.port)) === at.ticket) return;
    if (child.exitCode !== null) break;
    await new Promise((done) => setTimeout(done, 100));
  }
  throw new Error(
    `the server did not start: ${readFileSync(join(at.dir, "server.log"), "utf8").trim()}`,
  );
}

function listen(/** @type {Place} */ at) {
  createServer(handler(at.root, join(at.dir, "site"))).listen(at.port, HOST, () => {
    writeFileSync(join(at.dir, "server.json"), JSON.stringify({ pid: process.pid }));
  });
}

/**
 * Ends the server; its pid counts only while its port answers for its ticket. Without a ticket
 * (a detached HEAD) whatever shots answer are meant.
 */
async function stop(
  /** @type {string} */ root,
  /** @type {number} */ port,
  /** @type {string | null} */ wanted,
) {
  const ticket = await answering(port);
  if (ticket === "")
    throw new Error(
      `port ${port} does not answer as the shots: a server that hangs, or another process; end it by hand`,
    );
  if (ticket === null || (wanted && ticket !== wanted)) return "no server running";
  const file = join(shotsDir(root, ticket), "server.json");
  /** @type {number} */
  let pid;
  try {
    pid = JSON.parse(readFileSync(file, "utf8")).pid;
  } catch {
    throw new Error(
      `the shots of ${ticket} still answer on port ${port}, but ${file} does not name the process: end it by hand`,
    );
  }
  process.kill(pid);
  while ((await answering(port)) === ticket) await new Promise((r) => setTimeout(r, 50));
  rmSync(file, { force: true });
  return "stopped";
}

async function main(/** @type {string} */ mode) {
  const root = git(process.cwd(), "rev-parse", "--show-toplevel").trim();
  const branch = git(root, "rev-parse", "--abbrev-ref", "HEAD").trim();
  const port = Number(process.env.SHOTS_PORT) || PORT;
  if (mode === "--stop")
    return console.log(await stop(root, port, branch === "HEAD" ? null : ticketOf(branch)));
  const ticket = ticketOf(branch);
  const at = { root, dir: shotsDir(root, ticket), ticket, port };
  if (mode === "--listen") return listen(at);
  await start(at);
  console.log(`http://${HOST}:${port}/`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(process.argv[2] ?? "").catch((e) => {
    console.error(`shots:serve: ${e.message}`);
    process.exitCode = 1;
  });
}
