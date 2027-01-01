// What the boards in design/redesign/ are drawn with is what the app has: the colors of each mode, the
// text styles and the corner radii.
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ownColors, radius, type } from "../../mods/bakers/ui/tokens.js";

const ROOT = join(import.meta.dir, "../..");
const HTML = join(ROOT, "design/redesign/html");
const read = (file: string) => readFileSync(join(HTML, file), "utf8");
const boards = readdirSync(HTML).filter((f) => f.endsWith(".dc.html"));

/** Colors on the boards that are not the app's to draw. */
const OTHERS: Record<string, string> = {
  "#ff5f57": "macOS: the window's close button",
  "#febc2e": "macOS: the window's minimize button",
  "#28c840": "macOS: the window's zoom button",
  "#f3ce3a": "the picture of a user, and dark mode's accent",
  "#b8432f": "the picture of the project acme-shop",
  "#2b2116": "the ink on those pictures, and light mode's foreground",
  "#ffffff": "the sign on the project's picture, and light mode's text on solid",
};

describe.each(["light", "dark"] as const)("the %s boards", (mode) => {
  const files = boards.filter((f) => f.startsWith("Dark-") === (mode === "dark"));

  test("use the colors of the app", () => {
    const theme = JSON.parse(
      readFileSync(join(ROOT, `mods/bakers/themes/bakers-${mode}.json`), "utf8"),
    );
    const known = new Set(
      [theme.background, ...Object.values<string>(theme.colors), ...Object.values(ownColors[mode])]
        .map((c) => c.toLowerCase())
        .concat(Object.keys(OTHERS)),
    );
    const unknown = files.flatMap((f) =>
      // not `&#160;`, which is a space
      [...read(f).matchAll(/(?<!&)#[0-9a-f]{3,8}\b/gi)]
        .map(([color]) => color.toLowerCase())
        .filter((color) => !known.has(color))
        .map((color) => `${f}: ${color}`),
    );
    expect(files).toHaveLength(25);
    expect([...new Set(unknown)]).toEqual([]);
  });
});

describe("the board Tokens", () => {
  const page = read("Light-Tokens.dc.html");
  const texts = page.split(/<[^>]+>/).map((t) => t.trim());

  test("names the text styles the app has", () => {
    const named = texts.flatMap((text, i) => {
      const m = /^(.+) (\d+)\/(\d+), (\d+)$/.exec(text);
      if (!m) return [];
      const name = texts
        .slice(0, i)
        .filter((t) => t in type)
        .pop() as keyof typeof type;
      return [[name, { family: m[1], size: +m[2], weight: +m[4], line: +m[3] }] as const];
    });
    expect(named).toHaveLength(10);
    for (const [name, style] of named) expect([name, type[name]]).toEqual([name, style]);
  });

  test("names the radii the app has", () => {
    const from = texts.indexOf("Radien") + 1;
    const shown = texts.slice(from, texts.indexOf("Zeilenhöhen")).filter((t) => /^\d+$/.test(t));
    expect(shown.map(Number)).toEqual(Object.values(radius));
  });
});
