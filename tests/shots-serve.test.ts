import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, request, type Server } from "node:http";
import { connect } from "node:net";
import { join } from "node:path";
import { handler, staleReason } from "../scripts/shots/serve.js";
import { shotsDir } from "../scripts/shots/site.js";
import { makeRepo, type Repo } from "./git-fixture";

const SERVE = join(import.meta.dir, "../scripts/shots/serve.js");
const TICKET = "HERDRAPP-7";
const PNG = "\x89PNG picture";

let repo: Repo;
let site = "";
let shot = "";
let port = 0;
/** The servers a test started: ended by pid, as a failing test may have broken `--stop`. */
const started = new Set<number>();

function commitFile(path: string, text: string): string {
  mkdirSync(join(repo.dir, path, ".."), { recursive: true });
  writeFileSync(join(repo.dir, path), text);
  repo.git("add", "-A");
  return repo.commit(`change ${path}`);
}

function writeSite() {
  mkdirSync(site, { recursive: true });
  const scene = {
    name: "tickets",
    title: "Tickets",
    before: null,
    after: "tickets-after.png",
    board: "tickets-board.png",
  };
  writeFileSync(
    join(site, "shots.json"),
    JSON.stringify({
      ticket: TICKET,
      before: shot,
      after: shot,
      taken: "2026-12-30T10:00:00Z",
      width: 1440,
      height: 900,
      scenes: [scene],
    }),
  );
  writeFileSync(join(site, "index.html"), "<!doctype html>the page");
  writeFileSync(join(site, "tickets-after.png"), PNG, "latin1");
  writeFileSync(join(site, "tickets-board.png"), PNG, "latin1");
  writeFileSync(join(site, "stray.png"), PNG, "latin1");
  writeFileSync(join(site, "..", "server.json"), "{}");
}

/** A port nothing listens on. */
async function freePort(): Promise<number> {
  const s = createServer();
  await new Promise<void>((done) => s.listen(0, "127.0.0.1", done));
  const free = (s.address() as any).port;
  await new Promise((done) => s.close(done));
  return free;
}

function serve(...args: string[]) {
  const r = Bun.spawnSync(["node", SERVE, ...args], {
    cwd: repo.dir,
    env: { ...process.env, SHOTS_PORT: String(port) },
    stderr: "pipe",
  });
  if (existsSync(join(site, "..", "server.json")) && pid()) started.add(pid());
  const out = r.stdout.toString().trim();
  return { code: r.exitCode, last: out.split("\n").at(-1) ?? "", err: r.stderr.toString().trim() };
}

const pid = () => JSON.parse(readFileSync(join(site, "..", "server.json"), "utf8")).pid as number;

type Answer = { status: number; header(name: string): string; text: string; bytes: number };

/** A request of its own: another test file may have replaced the global fetch. */
function ask(url: string, method = "GET"): Promise<Answer> {
  return new Promise((done, fail) => {
    const req = request(url, { method, agent: false }, (res) => {
      const parts: Buffer[] = [];
      res.on("data", (d) => parts.push(d));
      res.on("end", () => {
        const body = Buffer.concat(parts);
        done({
          status: res.statusCode ?? 0,
          header: (name) => String(res.headers[name] ?? ""),
          text: body.toString(),
          bytes: body.length,
        });
      });
    });
    req.on("error", fail);
    req.end();
  });
}

/** The status line of a request whose path is sent as it is, not normalized as fetch does. */
function rawStatus(at: number, path: string): Promise<number> {
  return new Promise((done, fail) => {
    const s = connect(at, "127.0.0.1", () =>
      s.write(`GET ${path} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`),
    );
    let text = "";
    s.on("data", (d) => {
      text += d;
    });
    s.on("end", () => done(Number(text.split(" ")[1])));
    s.on("error", fail);
  });
}

beforeEach(async () => {
  repo = makeRepo();
  repo.git("checkout", "-q", "-b", "feat/herdrapp-7-new-view");
  commitFile(".gitignore", "assets-ai/\n");
  shot = commitFile("mods/bakers/main.js", "one");
  site = join(shotsDir(repo.dir, TICKET), "site");
  port = await freePort();
});

afterEach(() => {
  for (const p of started)
    try {
      process.kill(p, "SIGKILL");
    } catch {
      // the test ended it
    }
  started.clear();
  repo.remove();
});

describe("a request", () => {
  let server: Server;
  let base = "";

  beforeEach(async () => {
    writeSite();
    server = createServer(handler(repo.dir, site));
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    base = `http://127.0.0.1:${(server.address() as any).port}`;
  });
  afterEach(() => {
    server.close();
  });

  test("serves only the page and its pictures", async () => {
    const page = await ask(`${base}/`);
    expect(page.status).toBe(200);
    expect(page.header("content-type")).toContain("text/html");
    expect(page.header("x-robots-tag")).toBe("noindex");
    expect(page.header("x-shots")).toBe(TICKET);
    expect(page.text).toContain("the page");
    expect((await ask(`${base}/tickets-board.png`)).status).toBe(200);
    const picture = await ask(`${base}/tickets-after.png`);
    expect(picture.status).toBe(200);
    expect(picture.header("content-type")).toBe("image/png");
    expect(picture.bytes).toBe(PNG.length);
    const at = Number(new URL(base).port);
    for (const path of [
      "/shots.json",
      "/index.html",
      "/stray.png",
      "/../server.json",
      "/%2e%2e/server.json",
      "/..%2fserver.json",
      "//server.json",
    ])
      expect([path, await rawStatus(at, path)]).toEqual([path, 404]);
  });

  test("only reads", async () => {
    expect((await ask(`${base}/`, "POST")).status).toBe(405);
    expect((await ask(`${base}/`, "HEAD")).status).toBe(200);
  });

  test("answers 410 once the UI changed", async () => {
    commitFile("docs/guide.md", "text");
    expect((await ask(`${base}/`)).status).toBe(200);
    commitFile("mods/bakers/main.js", "two");
    for (const path of ["/", "/tickets-after.png", "/tickets-board.png"]) {
      const r = await ask(base + path);
      expect(r.status).toBe(410);
      expect(r.text).toContain(
        `the UI changed since the shots (${shot.slice(0, 7)}): run npm run shots`,
      );
    }
  });

  test("says so while there are no shots", async () => {
    rmSync(join(site, "shots.json"));
    const r = await ask(`${base}/`);
    expect(r.status).toBe(410);
    expect(r.text).toContain(`no shots for ${TICKET}: run npm run shots`);
  });
});

test("shots of a commit Git does not know are outdated", () => {
  shot = "0".repeat(40);
  writeSite();
  expect(staleReason(repo.dir, site)).toContain("0000000");
});

describe("the command", () => {
  test("refuses shots older than the UI", () => {
    writeSite();
    commitFile("mods/bakers/main.js", "two");
    const r = serve();
    expect(r.code).toBe(1);
    expect(r.err).toContain(
      `the UI changed since the shots (${shot.slice(0, 7)}): run npm run shots`,
    );
  });

  test("says when there are no shots", () => {
    const r = serve();
    expect(r.code).toBe(1);
    expect(r.err).toContain(`no shots for ${TICKET}: run npm run shots`);
  });

  test("starts once and again after a crash", async () => {
    writeSite();
    commitFile("docs/guide.md", "text");
    const address = `http://127.0.0.1:${port}/`;
    expect(serve()).toEqual({ code: 0, last: address, err: "" });
    const first = pid();
    expect(serve().last).toBe(address);
    expect(pid()).toBe(first);
    process.kill(first, "SIGKILL");
    await Bun.sleep(100);
    expect(serve().last).toBe(address);
    expect(pid()).not.toBe(first);
    expect((await ask(address)).status).toBe(200);
  });

  test("--stop ends it, also twice", async () => {
    writeSite();
    serve();
    expect(serve("--stop").code).toBe(0);
    await expect(ask(`http://127.0.0.1:${port}/`)).rejects.toThrow();
    expect(existsSync(join(site, "..", "server.json"))).toBe(false);
    expect(serve("--stop").code).toBe(0);
  });

  test("--stop fails while the server answers and its pid is unknown", () => {
    writeSite();
    serve();
    const running = pid();
    rmSync(join(site, "..", "server.json"));
    const r = serve("--stop");
    process.kill(running);
    expect(r.code).toBe(1);
    expect(r.err).toContain(`the shots of ${TICKET} still answer on port ${port}`);
  });

  test("--stop ends it on a detached HEAD too", async () => {
    writeSite();
    serve();
    repo.git("checkout", "-q", "--detach");
    expect(serve("--stop")).toEqual({ code: 0, last: "stopped", err: "" });
    await expect(ask(`http://127.0.0.1:${port}/`)).rejects.toThrow();
  });

  test("--stop fails and names the port while a server hangs on it", async () => {
    // Takes connections and never answers.
    const hung = createServer(() => {});
    await new Promise<void>((done) => hung.listen(port, "127.0.0.1", done));
    const p = Bun.spawn(["node", SERVE, "--stop"], {
      cwd: repo.dir,
      env: { ...process.env, SHOTS_PORT: String(port) },
      stderr: "pipe",
    });
    const err = await new Response(p.stderr).text();
    const code = await p.exited;
    hung.closeAllConnections();
    hung.close();
    expect(code).toBe(1);
    expect(err).toContain(`port ${port} does not answer as the shots`);
  });

  test("leaves a port of another process alone and names it", async () => {
    writeSite();
    const other = createServer((_, res) => res.end("other"));
    await new Promise<void>((done) => other.listen(port, "127.0.0.1", done));
    // Not spawnSync: this process has to answer.
    const p = Bun.spawn(["node", SERVE], {
      cwd: repo.dir,
      env: { ...process.env, SHOTS_PORT: String(port) },
      stderr: "pipe",
    });
    const err = await new Response(p.stderr).text();
    expect(await p.exited).toBe(1);
    expect(err).toContain(`port ${port} is taken`);
    other.close();
  });
});
