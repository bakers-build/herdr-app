// The Biome rules the HERDRAPP-3 review asked for, checked against the repo's biome.json.
// Each snippet is linted as a real file in a throwaway git repo that carries a copy of
// biome.json, so no fixture ever lands in mods/.
import { afterAll, expect, test } from "bun:test";
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { makeRepo } from "./git-fixture";

const root = new URL("..", import.meta.url).pathname;
const biome = join(root, "node_modules/.bin/biome");
const repo = makeRepo();
copyFileSync(join(root, "biome.json"), join(repo.dir, "biome.json"));
afterAll(() => repo.remove());

function lint(path: string, source: string) {
  const file = join(repo.dir, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, source);
  try {
    const r = Bun.spawnSync([biome, "lint", "--colors=off", path], { cwd: repo.dir });
    return { code: r.exitCode, out: r.stdout.toString() + r.stderr.toString() };
  } finally {
    rmSync(file);
  }
}

const cases: [string, string][] = [
  ["noUnusedImports", 'import { box } from "gpui-kit";\nexport const a = 1;\n'],
  ["noUnusedVariables", "export function f() {\n  const unused = 1;\n  return 2;\n}\n"],
  ["noFloatingPromises", 'export function f() {\n  fetch("https://example.invalid");\n}\n'],
  ["noConsole", 'export function f() {\n  console.log("x");\n}\n'],
];

for (const [rule, source] of cases) {
  test(`${rule} is an error in mods/`, () => {
    const r = lint("mods/bakers/lint-fixture.js", source);
    expect(r.out).toContain(rule);
    expect(r.code).not.toBe(0);
  });
}

test("console is allowed in scripts/ and tests/", () => {
  const source = 'export function f() {\n  console.log("x");\n}\n';
  for (const path of ["scripts/lint-fixture.ts", "tests/lint-fixture.ts"]) {
    const r = lint(path, source);
    expect(r.out).not.toContain("noConsole");
    expect(r.code).toBe(0);
  }
});

const ifs = (n: number) =>
  `export function f(/** @type {number} */ a) {\n${"  if (a) a++;\n".repeat(n)}  return a;\n}\n`;
const lines = (n: number) =>
  `export function f() {\n  let a = 0;\n${"  a++;\n".repeat(n)}  return a;\n}\n`;
const params = (n: number) =>
  `export function f(${Array.from({ length: n }, (_, i) => `p${i}`)}) {\n  return [${Array.from({ length: n }, (_, i) => `p${i}`)}];\n}\n`;

const limits: [string, string, string][] = [
  ["noExcessiveCognitiveComplexity", ifs(20), ifs(21)],
  ["noExcessiveLinesPerFunction", lines(50), lines(70)],
  ["useMaxParams", params(4), params(5)],
];
for (const [rule, within, over] of limits) {
  test(`${rule} warns over its limit and never fails the lint`, () => {
    expect(lint("mods/bakers/lint-fixture.js", within).out).not.toContain(rule);
    const r = lint("mods/bakers/lint-fixture.js", over);
    expect(r.out).toContain(rule);
    expect(r.code).toBe(0);
  });
}

test("tests may be long, but not complex", () => {
  expect(lint("tests/lint-fixture.ts", lines(70)).out).not.toContain("noExcessiveLinesPerFunction");
  expect(lint("tests/lint-fixture.ts", ifs(21)).out).toContain("noExcessiveCognitiveComplexity");
});

test("biome.json sets the limits and the lint script prints every finding", () => {
  const read = (p: string) => JSON.parse(readFileSync(join(root, p), "utf8"));
  expect(read("biome.json").linter.rules.complexity).toEqual({
    noExcessiveCognitiveComplexity: { level: "warn", options: { maxAllowedComplexity: 20 } },
    noExcessiveLinesPerFunction: { level: "warn", options: { maxLines: 60 } },
    useMaxParams: { level: "warn", options: { max: 4 } },
  });
  expect(read("package.json").scripts.lint).toBe("biome lint --max-diagnostics=none .");
});
