import { beforeEach, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { env, reset } from "../harness";
import { ratio } from "../tokens/ratio";

const { div } = await import("gpui-kit");
const scales = await import("../../mods/bakers/ui/tokens.js");
const { fonts, ownColors, type: styles } = scales;
const { half, legible, own, radius, row, space, strong, type } = await import(
  "../../mods/bakers/ui/theme.js"
);

beforeEach(reset);

test("a text style is applied whole", () => {
  const el: any = div().map(type.meta);
  expect([el.calls.font_family, el.calls.text_size, el.calls.font_weight]).toEqual([
    ["Spline Sans"],
    [11],
    [400],
  ]);
  // a multiple, so a larger heading inside keeps its room
  expect(el.calls.line_height[0]).toBeCloseTo(14 / 11, 3);
  expect(Object.keys(type)).toEqual(Object.keys(styles));
});

test("the views get spacing, radii and rows from the same place", () => {
  expect([space, radius, row]).toEqual([scales.space, scales.radius, scales.row]);
});

test("strong keeps the style and changes the weight", () => {
  const el: any = div().map(type.label).map(strong);
  expect(el.calls.font_weight).toEqual([600]);
  expect(el.calls.text_size).toEqual([12]);
});

test("own colors follow the shown theme's background, whatever the system's mode", () => {
  const shown = (background: string) => {
    env.theme = { background };
    return own();
  };
  expect(shown("#ffffff")).toEqual(ownColors.light as any);
  expect(shown("#fffdf8ff")).toEqual(ownColors.light as any);
  expect(shown("#17191d")).toEqual(ownColors.dark as any);
  expect(shown("#17191dff")).toEqual(ownColors.dark as any);
  expect(shown("nonsense")).toEqual(ownColors.dark as any);
});

test("legible gives way to the fallback below 4.5:1", () => {
  expect(legible("#718F39", "#FFFDF8", "#2B2116")).toBe("#2B2116");
  expect(legible("#2B2116", "#FFFDF8", "#000000")).toBe("#2B2116");
  expect(legible("#2B2116", "#nonsense", "#000000")).toBe("#000000");
});

// Herdr 0.1.21's presets and its shipped atom-one-dark: background, foreground of the panels.
const PRESETS: Record<string, [any, any]> = {
  graphite: ["#17191d", "#eeeeef"],
  ink: ["#111720", "#eeeeef"],
  moss: ["#151c19", "#eeeeef"],
  paper: ["#ffffff", "#1b1b1e"],
  "atom-one-dark": ["#21252b", "#eeeeef"],
};

for (const [name, [background, foreground]] of Object.entries(PRESETS))
  test(`over Herdr's ${name} the own colors stay readable`, () => {
    env.theme = { background, foreground };
    const o: Record<string, any> = own();
    const pairs = Object.keys(o)
      .filter((k) => k.endsWith("_tint"))
      .map((tint) => [tint, o[tint.replace(/_tint$/, "_ink")], o[tint]]);
    for (const fill of ["state_review", "state_done"]) pairs.push([fill, o.state_ink, o[fill]]);
    for (const kind of ["type_feature", "type_bug", "type_chore"])
      pairs.push([kind, legible(o[kind], background, foreground), background]);
    expect(pairs).toHaveLength(10);
    expect(pairs.filter(([, text, back]) => ratio(text, back) < 4.5)).toEqual([]);
  });

const FONTS = new URL("../../mods/bakers/fonts", import.meta.url).pathname;

test("every font file has its license beside it and the README's checksum", () => {
  const files = readdirSync(FONTS).filter((f) => f.endsWith(".ttf"));
  const readme = readFileSync(join(FONTS, "README.md"), "utf8");
  expect(files).toHaveLength(7);
  for (const file of files) {
    const sum = createHash("sha256")
      .update(readFileSync(join(FONTS, file)))
      .digest("hex");
    const license = `${file.split("-")[0]}-OFL.txt`;
    expect(readme).toContain(`| \`${file}\` | \`${license}\` | \`${sum}\` |`);
    expect(readFileSync(join(FONTS, license), "utf8")).toContain("SIL Open Font License");
  }
});

test("every family and weight a style names has its file", () => {
  const WEIGHT: Record<number, string> = {
    400: "Regular",
    500: "Medium",
    600: "SemiBold",
    700: "Bold",
  };
  const files = readdirSync(FONTS);
  for (const { family, weight } of Object.values(styles))
    expect(files).toContain(`${family.replaceAll(" ", "")}-${WEIGHT[weight]}.ttf`);
  expect(fonts).toHaveLength(3);
});

test("a line of an icon ends round, as on the boards", () => {
  const ICONS = new URL("../../mods/bakers/ui/icons", import.meta.url).pathname;
  for (const name of ["chevron-down", "chevron-right", "arrow-right", "external"]) {
    const svg = readFileSync(join(ICONS, `${name}.svg`), "utf8");
    expect(svg).toContain('stroke-linecap="round" stroke-linejoin="round"');
  }
});

test("half a color is the middle between it and what is behind it", () => {
  expect(half("#2b2116", "#fffdf8")).toBe("#958f87");
  expect(half("#ffffff", "#FFFDF8")).toBe("#fffefc");
  expect(half("#ffffff00", "#102030")).toBe("#102030"); // see-through already shows what is behind
  expect(half("accent" as any, "#fffdf8")).toBe("accent" as any); // no color we can read
});
