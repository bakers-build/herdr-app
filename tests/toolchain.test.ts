// One Bun version: package.json pins it, and every other place that names it must agree. The kit
// .bakers/kits/toolchain brings that Bun into the VM of every ticket.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "..");
const KIT = ".bakers/kits/toolchain";
const read = (file: string) => readFileSync(join(ROOT, file), "utf8");
const PINNED = JSON.parse(read("package.json")).packageManager.replace(/^bun@/, "");

/** Every version the pattern finds; a pattern that finds none fails instead of comparing nothing. */
const found = (file: string, pattern: RegExp) => {
  const versions = [...read(file).matchAll(pattern)].map((m) => m[1]);
  if (!versions.length) throw new Error(`${file}: nothing matches ${pattern}`);
  return versions;
};

const PLACES: Record<string, () => string[]> = {
  "package.json": () => [JSON.parse(read("package.json")).engines.bun],
  [`${KIT}/toolchain.yaml`]: () => [
    (Bun.YAML.parse(read(`${KIT}/toolchain.yaml`)) as any).args.bun.default,
  ],
  ".github/workflows/ci.yml": () =>
    found(".github/workflows/ci.yml", /BUN_VERSION: *["']?([\d.]+)/g),
  "tests/shots/Dockerfile": () => found("tests/shots/Dockerfile", /oven\/bun:([\w.-]+)/g),
  "README.md": () => [
    ...found("README.md", /bun-v([\d.]+)/g),
    ...found("README.md", /\[Bun\]\(https:\/\/bun\.sh\) (\d+\.\d+\.\d+)/g),
  ],
};

for (const [file, versions] of Object.entries(PLACES))
  test(`${file} has the Bun version of package.json`, () => {
    expect(PINNED).toMatch(/^\d+\.\d+\.\d+$/);
    const all = versions();
    expect(all).toEqual(all.map(() => PINNED));
  });

test("bakers adds the kit to every ticket's VM", async () => {
  const config = (await import(join(ROOT, ".bakers/project.config.js"))).default;
  expect(config.runtime.kits).toEqual({ toolchain: {} });
});

test("the kit builds with its own Bun argument and only adds files", () => {
  const stages = read(`${KIT}/toolchain.dockerfile`).split(/^FROM /m);
  expect(stages[0]).toMatch(/^ARG BUN_VERSION$/m);
  expect(stages.at(-1)).toMatch(/^scratch\n/);
  // bakers refuses a kit whose last stage sets a variable: only its files reach the VM.
  expect(stages.at(-1)).not.toMatch(/^\s*ENV\s/im);
});

test("WORKFLOW.md says how a run calls the check", () => {
  const validate = read("WORKFLOW.md")
    .split(/^## /m)
    .find((s) => s.startsWith("bb-phase-validate\n"));
  for (const part of ["bun install --frozen-lockfile", "bun run check", KIT])
    expect(validate).toContain(part);
});
