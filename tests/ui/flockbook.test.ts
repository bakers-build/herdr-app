// Flockbook's vendored assets in the framework: the icons and the MIT notice stay the Bakery's, byte for byte.
import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import "../harness";

const ROOT = join(import.meta.dir, "../..");
const LEGACY = join(ROOT, "mods/bakery/icons");
const NEW = join(ROOT, "mods/bakers/ui/icons/flockbook");

test("the Flockbook icons are the Bakery's, byte for byte", async () => {
  const { flockIcon } = await import("../../mods/bakers/ui/theme.js");
  const names = readdirSync(LEGACY).filter((n) => n.endsWith(".svg"));
  expect(names.length).toBeGreaterThan(0);
  expect(readdirSync(NEW).sort()).toEqual(names.sort());
  for (const n of names) {
    const name = n.slice(0, -".svg".length);
    expect(flockIcon(name)).toBe(`mods/bakers/ui/icons/flockbook/${n}`);
    expect(readFileSync(join(ROOT, flockIcon(name)))).toEqual(readFileSync(join(LEGACY, n)));
  }
});

test("LICENSE-flockbook is the Bakery's MIT notice", () => {
  expect(readFileSync(join(ROOT, "mods/bakers/LICENSE-flockbook"), "utf8")).toBe(
    readFileSync(join(ROOT, "mods/bakery/LICENSE"), "utf8"),
  );
});
