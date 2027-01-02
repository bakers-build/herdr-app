// The layout window test patches its copy of the mod by text. A text that moved is found here, not minutes
// later in a window.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PATCHES } from "./e2e/patches";

const MOD = join(import.meta.dir, "../mods/bakers");

for (const [file, patches] of Object.entries(PATCHES))
  test(`${file} has each patched text once`, () => {
    const code = readFileSync(join(MOD, file), "utf8");
    const times = patches.map(([text]) => [text, code.split(text).length - 1]);
    expect(times).toEqual(patches.map(([text]) => [text, 1]));
  });
