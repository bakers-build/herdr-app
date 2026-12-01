import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dir, "..");
const read = (f: string) => readFileSync(resolve(root, f), "utf8");

// The prototype's tests stub gpui-kit and herdr; herdr-app's tests use other fakes. They
// must never share one `bun test` process, so each run has its own root and preload.
test("herdr-app's run stays in tests/ and the prototype's run has its own preload and coverage dir", () => {
  expect(read("bunfig.toml")).toContain('root = "tests"');
  const scripts = JSON.parse(read("package.json")).scripts;
  expect(scripts.test).toContain(
    "bun test --coverage --coverage-dir coverage/flockbook --preload ./tests-flockbook/setup.mjs ./tests-flockbook",
  );
  expect(read("tests-flockbook/setup.mjs")).toContain('mock.module("gpui-kit"');
});
