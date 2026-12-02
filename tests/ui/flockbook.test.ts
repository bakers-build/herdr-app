// Flockbook's vendored assets in the framework: the icons and the MIT notice stay the Bakery's, byte for byte (their
// SHA-256 sums were recorded while mods/bakery still held the originals).
import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import "../harness";

const ROOT = join(import.meta.dir, "../..");
const NEW = join(ROOT, "mods/bakers/ui/icons/flockbook");
const LICENSE = join(ROOT, "mods/bakers/LICENSE-flockbook");
// mods/bakery/icons as the Bakery had them.
const NAMES = [
  "arrow-down",
  "bell",
  "branch",
  "check",
  "chevron-down",
  "chevron-right",
  "close",
  "copy",
  "doc",
  "eye-off",
  "file-text",
  "folder",
  "gear",
  "globe",
  "grid",
  "image",
  "link",
  "message",
  "mic",
  "phone",
  "plus",
  "refresh",
  "search",
  "send",
  "sidebar",
  "sliders",
  "spinner",
  "split",
  "terminal",
  "tool",
];
const sha = (path: string) =>
  new Bun.CryptoHasher("sha256").update(readFileSync(path)).digest("hex");

test("the Flockbook icon folder holds exactly the Bakery's 30 names", async () => {
  const { flockIcon } = await import("../../mods/bakers/ui/theme.js");
  expect(NAMES).toHaveLength(30);
  expect(readdirSync(NEW).sort()).toEqual(NAMES.map((n) => `${n}.svg`));
  for (const n of NAMES) expect(flockIcon(n)).toBe(`mods/bakers/ui/icons/flockbook/${n}.svg`);
});

test("each Flockbook icon and LICENSE-flockbook keep the Bakery's bytes", () => {
  const sums: Record<string, string> = {};
  for (const n of NAMES) sums[`${n}.svg`] = sha(join(NEW, `${n}.svg`));
  sums["LICENSE-flockbook"] = sha(LICENSE);
  expect(sums).toMatchSnapshot();
});

test("LICENSE-flockbook names Minchen Lee and the MIT License", () => {
  const text = readFileSync(LICENSE, "utf8");
  expect(text).toStartWith("MIT License\n");
  expect(text).toContain("Copyright (c) 2026 Minchen Lee");
});
