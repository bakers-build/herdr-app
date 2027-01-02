// Views name what they look like (ui/theme.js) and hold no color, font, text size, weight, line
// height, padding, margin, gap or radius of their own: docs/design-tokens.md. Widths of a column,
// icon sizes, 1 px lines and heights belong to one view and stay numbers.
import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const MOD = new URL("../../mods/bakers", import.meta.url).pathname;
/** The generated values themselves. */
const VALUES = "ui/tokens.js";

const STYLES =
  /\.(text_size|line_height|font_weight|[pm][xytrbl]?|gap(?:_[xy])?|rounded(?:_(?:t|b|l|r|tl|tr|bl|br))?)\(/g;
/** gpui's own fixed steps, such as .p_2(), .gap_1(), .rounded_md(), .text_sm(), .font_bold(). */
const STEPS =
  /\.(?:(?:[pm][xytrbl]?|gap(?:_[xy])?)_\w+|rounded_(?:none|xs|sm|md|lg|\d?xl)|text_(?:xs|sm|base|lg|\d?xl)|font_(?:thin|extralight|light|normal|medium|semibold|bold|extrabold|black))\(\)/g;
/** A number but 0, or a constant's name, which hides one. */
const FIXED = /(?<![\w.$])(?!0+(?:\.0+)?(?![\w.]))[\d.]*\d|\b[A-Z][A-Z\d]*(?:_[A-Z\d]+)*\b(?!\.)/;

/** Comments go, strings stay: "https://…" is none. */
const code = (source: string) =>
  source.replace(
    /("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|\/\/[^\n]*|\/\*[\s\S]*?\*\//g,
    (_all, text) => text ?? "",
  );

/** A call's argument: from after its parenthesis to the one that closes it. */
function argument(source: string, from: number): string {
  let depth = 1;
  let i = from;
  for (; i < source.length && depth > 0; i++)
    depth += source[i] === "(" ? 1 : source[i] === ")" ? -1 : 0;
  return source.slice(from, i - 1);
}

/** The fixed values in a file's text. `options`: also in the options of a component. */
function fixedValues(source: string, options = true): string[] {
  const text = code(source);
  const found: string[] = [];
  for (const m of text.matchAll(STYLES)) {
    const arg = argument(text, m.index + m[0].length);
    if (FIXED.test(arg)) found.push(`${m[0]}${arg})`);
  }
  for (const m of text.matchAll(STEPS)) found.push(m[0]);
  for (const m of text.matchAll(/["'`]#[\da-f]{3,8}["'`]|\brgba?\(/gi)) found.push(m[0]);
  for (const m of text.matchAll(/\.font_family\(\s*["'`][^)]*\)/g)) found.push(m[0]);
  if (options)
    for (const m of text.matchAll(/\b(?:size|px|py|gap):\s*[\d.]*[1-9][\d.]*/g)) found.push(m[0]);
  return found;
}

for (const bad of [
  ".text_size(11)",
  ".px(o.primary ? 12 : 8)",
  ".pr(BAR_W)",
  ".mt(-2)",
  ".gap(0.5)",
  ".rounded(size === 8 ? 3 : 4)",
  '.line_height("23px")',
  ".font_weight(400)",
  ".font_semibold()",
  ".gap_2()",
  ".rounded_md()",
  ".text_sm()",
  '.bg("#fff")',
  '.bg("rgb(1, 2, 3)")',
  '.font_family("Inter")',
  "{ size: 11 }",
  "{ px: 6 }",
])
  test(`found: ${bad}`, () => expect(fixedValues(`el${bad}`)).toHaveLength(1));

for (const good of [
  ".px(space.inline)",
  ".px(o.px ?? (o.primary ? space.stack : space.inline))",
  ".min_w(0)",
  ".p(0)",
  ".rounded(radius.sm)",
  ".rounded_full()",
  ".w(480)",
  ".border(1)",
  ".h(row.item)",
  ".map(type.meta)",
  ".text_color(t.muted)",
  '.child("#12 of 3")',
  "// #ffffff and .p(4)",
  "/* .text_size(11)\n#fff */",
])
  test(`not found: ${good}`, () => expect(fixedValues(`el${good}`)).toEqual([]));

test("a layout node's size is no component's option", () => {
  expect(fixedValues("{ size: { px: 368 } }", false)).toEqual([]);
});

test("no view holds a fixed value", () => {
  const files = readdirSync(MOD, { recursive: true, encoding: "utf8" })
    .filter((f) => f.endsWith(".js") && f !== VALUES)
    .sort();
  expect(files.length).toBeGreaterThan(100);
  const found = files.flatMap((f) =>
    fixedValues(
      readFileSync(join(MOD, f), "utf8"),
      /^ui\/|\/(?:components|view|form)\//.test(f),
    ).map((what) => `${f}: ${what.replace(/\s+/g, " ")}`),
  );
  expect(found).toEqual([]);
});
