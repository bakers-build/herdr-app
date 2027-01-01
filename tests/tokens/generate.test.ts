// The generator of the design tokens: how the Designbook's copy is read, and that what is
// committed is what it gives.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fonts, radius, row, space, type } from "../../mods/bakers/ui/tokens.js";
import { build, OUTPUT, stale } from "../../scripts/tokens/generate";
import { blobHash, resolver } from "../../scripts/tokens/resolve";

const ROOT = new URL("../..", import.meta.url).pathname;
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");
const $ = (value: unknown) => ({ $value: value });

test("a reference is followed, and dark falls back to the base", () => {
  const copy = {
    a: { x: $("#112233") },
    b: $("{a.x}"),
    c: $("4px"),
    d: $({ color: "{b}", size: "{c}" }),
    themes: { dark: { a: { x: $("#445566") } } },
  };
  expect(resolver(copy, "light")("b")).toBe("#112233");
  expect(resolver(copy, "dark")("b")).toBe("#445566");
  expect(resolver(copy, "dark")("c")).toBe(4);
  expect(resolver(copy, "dark")("d")).toEqual({ color: "#445566", size: 4 });
});

test("an unknown path, a circle and a browser-only value name the path", () => {
  const copy = {
    a: $("{b}"),
    b: $("{a}"),
    tall: $("calc(100dvh - 1px)"),
    top: $("var(--x)"),
    lost: $("{gone.away}"),
  };
  const get = resolver(copy, "light");
  expect(() => get("nope")).toThrow(/nope/);
  expect(() => get("lost")).toThrow(/gone\.away/);
  expect(() => get("a")).toThrow(/circle.*a/);
  expect(() => get("tall")).toThrow(/tall.*browser/);
  expect(() => get("top")).toThrow(/top.*browser/);
});

test("the mapping takes a token, a value of ours, or one per mode", () => {
  const files = build(read("design/design-tokens.yml"), read("design/herdr.yml"));
  expect(Object.keys(files)).toEqual(OUTPUT);
  const [light, dark] = OUTPUT.slice(0, 2).map((path) => JSON.parse(files[path]));
  expect(light.background).toBe("#fffdf8");
  expect(dark.background).toBe("#221a11");
  // ours in light, the web's in dark
  expect(light.colors.blocked).toBe("#7a5b00");
  expect(dark.colors.blocked).toBe("#f3ce3a");
  expect(light.ansi).toHaveLength(16);
  expect(dark.ansi).toHaveLength(16);
});

test("the committed output is what the copy and the mapping give", () => {
  expect(stale(ROOT)).toEqual([]);
});

test("the copy is the recorded commit's file", () => {
  const source = JSON.parse(read("design/source.json"));
  expect(source.commit).toMatch(/^[0-9a-f]{40}$/);
  expect(blobHash(readFileSync(join(ROOT, "design/design-tokens.yml")))).toBe(source.blob);
});

test("no text style is below 11 px, and the sizes are the agreed ones", () => {
  const sizes = Object.fromEntries(Object.entries(type).map(([k, v]) => [k, v.size]));
  expect(sizes).toEqual({
    page_title: 18,
    section_title: 15,
    item_title: 13,
    figure: 22,
    body: 13,
    body_strong: 13,
    label: 12,
    label_strong: 12,
    data: 12,
    data_plain: 12,
    meta: 11,
    badge: 11,
    eyebrow: 11,
  });
});

test("families and weights are the web's", () => {
  expect(fonts).toEqual(["Bricolage Grotesque", "Spline Sans", "Spline Sans Mono"]);
  expect([type.page_title.family, type.page_title.weight]).toEqual(["Bricolage Grotesque", 700]);
  expect([type.data.family, type.data.weight]).toEqual(["Spline Sans Mono", 500]);
  // a value is no name: the boards draw it in the regular weight
  expect([type.data_plain.family, type.data_plain.weight]).toEqual(["Spline Sans Mono", 400]);
  expect([type.body.family, type.body.weight]).toEqual(["Spline Sans", 400]);
});

test("spacing, radii and rows are the agreed ones", () => {
  expect(space).toEqual({
    hair: 2,
    inline_xs: 4,
    badge: 5,
    inline_sm: 6,
    inline: 8,
    inline_lg: 10,
    stack: 12,
    group: 16,
    block: 20,
    gutter: 24,
    part: 28,
    section: 32,
  });
  expect(radius).toEqual({ xs: 5, sm: 7, md: 10 });
  expect(row).toEqual({
    tag: 20,
    control_sm: 24,
    item: 26,
    control: 28,
    menu: 30,
    bar_sm: 32,
    bar: 40,
    header: 48,
  });
});

let dir = "";
beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "herdr-tokens-"));
  for (const path of ["design", ...OUTPUT]) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    cpSync(join(ROOT, path), join(dir, path), { recursive: true });
  }
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

for (const path of ["design/design-tokens.yml", ...OUTPUT])
  test(`one changed byte is stale: ${path}`, () => {
    const file = join(dir, path);
    const before = readFileSync(file);
    writeFileSync(file, Buffer.concat([before, Buffer.from("\n")]));
    try {
      expect(stale(dir)).toEqual([path]);
    } finally {
      writeFileSync(file, before);
    }
  });

test("an output that is missing is stale", () => {
  const file = join(dir, OUTPUT[0]);
  const before = readFileSync(file);
  rmSync(file);
  expect(stale(dir)).toEqual([OUTPUT[0]]);
  writeFileSync(file, before);
});
