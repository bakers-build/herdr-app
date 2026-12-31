import { afterEach, beforeEach, expect, test } from "bun:test";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { shotsDir } from "../scripts/shots/site.js";
import { replaceSite, take } from "../scripts/shots/take.js";
import { makeRepo, type Repo } from "./git-fixture";

type Call = { cmd: string; args: string[] };

let repo: Repo;
let calls: Call[] = [];
let base = "";
let head = "";
/** What the container does: writes into its output folder and ends with this code. */
let container: (out: string, before: string) => { code: number; out: string };

const dir = () => shotsDir(repo.dir, "HERDRAPP-7");
const site = () => join(dir(), "site");

function commitFile(path: string, text: string): string {
  mkdirSync(join(repo.dir, path, ".."), { recursive: true });
  writeFileSync(join(repo.dir, path), text);
  repo.git("add", "-A");
  return repo.commit(`change ${path}`);
}

/** Git and tar for real; Docker is what a test says. */
function run(cmd: string, args: string[], opts: object = {}) {
  calls.push({ cmd, args });
  if (cmd !== "docker") {
    const r = Bun.spawnSync([cmd, ...args], { cwd: repo.dir, stderr: "pipe", ...opts });
    return { code: r.exitCode ?? 1, out: r.stdout.toString() };
  }
  if (args[0] !== "run") return { code: 0, out: "" };
  const at = args.indexOf("tests/shots/run.ts");
  const [before, , out] = args.slice(at + 1);
  return container(out, before);
}

const shoot = () => take({ root: repo.dir, run, now: () => new Date("2026-12-30T10:20:30Z") });

/** A container that takes one picture per side. */
function works(out: string) {
  writeFileSync(join(out, "tickets-before.png"), "b");
  writeFileSync(join(out, "tickets-after.png"), "a");
  writeFileSync(
    join(out, "scenes.json"),
    JSON.stringify([
      {
        name: "tickets",
        title: "Tickets",
        before: "tickets-before.png",
        after: "tickets-after.png",
        changed: true,
      },
    ]),
  );
  return { code: 0, out: "" };
}

beforeEach(() => {
  repo = makeRepo();
  calls = [];
  container = works;
  commitFile(".gitignore", "assets-ai/\n");
  base = commitFile("mods/bakers/main.js", "one");
  repo.git("update-ref", "refs/remotes/origin/next", base);
  repo.git("checkout", "-q", "-b", "feat/herdrapp-7-new-view");
  head = commitFile("mods/bakers/main.js", "two");
});
afterEach(() => repo.remove());

test("refuses uncommitted changes of the UI", () => {
  writeFileSync(join(repo.dir, "mods/bakers/main.js"), "three");
  writeFileSync(join(repo.dir, "mods/bakers/new.js"), "new");
  expect(shoot).toThrow("commit the UI first: mods/bakers/main.js, mods/bakers/new.js");
  expect(calls.some((c) => c.cmd === "docker")).toBe(false);
});

test("refuses uncommitted changes of the scenes", () => {
  mkdirSync(join(repo.dir, "tests/shots"), { recursive: true });
  writeFileSync(join(repo.dir, "tests/shots/scenes.ts"), "new");
  expect(shoot).toThrow("commit the UI first: tests/shots/scenes.ts");
});

test("uncommitted changes elsewhere do not matter", () => {
  writeFileSync(join(repo.dir, "notes.md"), "text");
  expect(shoot()).toBe(site());
});

test("shows the merge base with next as before and HEAD as after", () => {
  let seen = "";
  container = (out, before) => {
    seen = readFileSync(join(before, "mods/bakers/main.js"), "utf8");
    return works(out);
  };
  // Another ticket lands in next: it must not show.
  repo.git("checkout", "-q", "main");
  repo.git("update-ref", "refs/remotes/origin/next", commitFile("mods/bakers/other.js", "x"));
  repo.git("checkout", "-q", "feat/herdrapp-7-new-view");
  expect(shoot()).toBe(site());
  expect(seen).toBe("one");
  // The scenes are chosen for this ticket.
  expect(calls.find((c) => c.args[0] === "run")?.args.at(-1)).toBe("HERDRAPP-7");
  expect(JSON.parse(readFileSync(join(site(), "shots.json"), "utf8"))).toEqual({
    ticket: "HERDRAPP-7",
    before: base,
    after: head,
    taken: "2026-12-30T10:20:30.000Z",
    width: 1440,
    height: 900,
    scenes: [
      {
        name: "tickets",
        title: "Tickets",
        before: "tickets-before.png",
        after: "tickets-after.png",
        changed: true,
      },
    ],
  });
  expect(readFileSync(join(site(), "index.html"), "utf8")).toContain("tickets-after.png");
  // Neither the exported tree nor the half-made site is left.
  expect(readdirSync(dir())).toEqual(["site"]);
  expect(repo.git("status", "--porcelain")).toBe("");
});

test("the container keeps Herdr's builds in the folder of this machine", () => {
  const was = process.env.HERDR_BUILDS;
  const builds = join(repo.dir, "assets-ai", "builds");
  process.env.HERDR_BUILDS = builds;
  try {
    shoot();
  } finally {
    if (was === undefined) delete process.env.HERDR_BUILDS;
    else process.env.HERDR_BUILDS = was;
  }
  const args = calls.find((c) => c.args[0] === "run")?.args ?? [];
  expect(args[args.indexOf(`${builds}:${builds}`) - 1]).toBe("-v");
  expect(args[args.indexOf(`HERDR_BUILDS=${builds}`) - 1]).toBe("-e");
  expect(existsSync(builds)).toBe(true); // made here, so it does not belong to root
});

test("new shots replace the old ones", () => {
  mkdirSync(site(), { recursive: true });
  writeFileSync(join(site(), "old-after.png"), "old");
  shoot();
  expect(existsSync(join(site(), "old-after.png"))).toBe(false);
  expect(existsSync(join(site(), "tickets-after.png"))).toBe(true);
});

test("a failed run keeps the old site", () => {
  mkdirSync(site(), { recursive: true });
  writeFileSync(join(site(), "index.html"), "old");
  container = (out) => {
    works(out);
    return { code: 1, out: "started\nshots: after/tickets: waited 30000 ms for the list\n" };
  };
  expect(shoot).toThrow("after/tickets: waited 30000 ms for the list");
  expect(readdirSync(dir())).toEqual(["site"]);
  expect(readFileSync(join(site(), "index.html"), "utf8")).toBe("old");
});

test("a new site that cannot take its place leaves the old one there", () => {
  mkdirSync(site(), { recursive: true });
  writeFileSync(join(site(), "index.html"), "old");
  expect(() => replaceSite(join(dir(), "missing"), site(), join(dir(), "site.old"))).toThrow();
  expect(readdirSync(dir())).toEqual(["site"]);
  expect(readFileSync(join(site(), "index.html"), "utf8")).toBe("old");
});

test("a run whose site cannot take its place keeps the old one", () => {
  mkdirSync(site(), { recursive: true });
  writeFileSync(join(site(), "index.html"), "old");
  container = (out) => {
    // The old site cannot step aside.
    mkdirSync(join(dir(), "site.old"));
    writeFileSync(join(dir(), "site.old", "file"), "");
    return works(out);
  };
  expect(shoot).toThrow("site.old");
  expect(readdirSync(dir())).toEqual(["site"]);
  expect(readFileSync(join(site(), "index.html"), "utf8")).toBe("old");
});

test("a failed run without a word names the container", () => {
  container = () => ({ code: 125, out: "" });
  expect(shoot).toThrow("the container ended with 125");
});

test("a missing next is named", () => {
  repo.git("update-ref", "-d", "refs/remotes/origin/next");
  expect(shoot).toThrow("git merge-base origin/next HEAD");
});
