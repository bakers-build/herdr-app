// Knip (bun run dead-code) against the repo's own knip.jsonc: the repository is clean, and each
// kind of dead code fails. It runs in a throwaway copy of the working tree, so no fixture ever
// lands in mods/ or scripts/.
import { afterAll, expect, test } from "bun:test";
import { cpSync, existsSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { makeRepo } from "./git-fixture";

const root = new URL("..", import.meta.url).pathname;
const repo = makeRepo();
afterAll(() => repo.remove());

const listed = Bun.spawnSync(["git", "ls-files", "-coz", "--exclude-standard"], { cwd: root });
for (const path of listed.stdout.toString().split("\0").filter(Boolean))
  if (existsSync(join(root, path))) cpSync(join(root, path), join(repo.dir, path));
symlinkSync(join(root, "node_modules"), join(repo.dir, "node_modules"));

function deadCode() {
  const r = Bun.spawnSync(["bun", "run", "dead-code"], { cwd: repo.dir });
  return { code: r.exitCode, out: r.stdout.toString() + r.stderr.toString() };
}

/** Runs the check with one file changed, then puts the file back. */
function deadCodeWith(path: string, change: (text: string) => string) {
  const file = join(repo.dir, path);
  const before = existsSync(file) ? readFileSync(file, "utf8") : null;
  writeFileSync(file, change(before ?? ""));
  try {
    return deadCode();
  } finally {
    if (before === null) rmSync(file);
    else writeFileSync(file, before);
  }
}

const SLOW = 60_000;

test(
  "the repository has no dead code",
  () => {
    const r = deadCode();
    expect(r.out).not.toContain("Unused");
    expect(r.code).toBe(0);
  },
  SLOW,
);

for (const path of [
  "mods/bakers/core/format.js",
  // store.js imports it as a namespace and passes the whole object on.
  "mods/bakers/ticket/repository.js",
  "scripts/check/hygiene.ts",
]) {
  test(
    `an unused export fails in ${path}`,
    () => {
      const r = deadCodeWith(path, (text) => `${text}\nexport const deadFixture = 1;\n`);
      expect(r.out).toContain("deadFixture");
      expect(r.code).toBe(1);
    },
    SLOW,
  );
}

for (const path of [
  "scripts/dead-fixture.ts",
  "scripts/dead-fixture.mjs",
  "mods/bakers/dead-fixture.ts",
]) {
  test(
    `an unused file fails: ${path}`,
    () => {
      const r = deadCodeWith(path, () => "console.log(1);\n");
      expect(r.out).toContain(path);
      expect(r.code).toBe(1);
    },
    SLOW,
  );
}

test(
  "an unused package fails",
  () => {
    const r = deadCodeWith("package.json", (text) => {
      const pkg = JSON.parse(text);
      pkg.devDependencies["left-pad"] = "1.3.0";
      return JSON.stringify(pkg, null, 2);
    });
    expect(r.out).toContain("left-pad");
    expect(r.code).toBe(1);
  },
  SLOW,
);

// Knip finds these files by itself, but then skips their exports: only an entry in knip.jsonc
// has them checked.
test("every file a script or the workflow runs is an entry in knip.jsonc", () => {
  const read = (path: string) => readFileSync(join(root, path), "utf8");
  const run = `${read("package.json")}\n${read(".github/workflows/ci.yml")}`.matchAll(
    /\bbun ((?:scripts|tests)\/[\w/-]+\.ts)/g,
  );
  const files = [...new Set([...run].map((m) => m[1]))];
  expect(files).toContain("scripts/check/hygiene.ts");
  const { entry } = Bun.JSONC.parse(read("knip.jsonc")) as { entry: string[] };
  expect(files.filter((f) => !entry.includes(f as string))).toEqual([]);
});
