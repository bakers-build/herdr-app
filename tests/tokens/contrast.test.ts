// Every text of the generated themes on every background it can stand on: 4.5:1 (WCAG AA).
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { ownColors } from "../../mods/bakers/ui/tokens.js";
import { ratio } from "./ratio";

const TEXTS = "foreground muted dim accent blocked working done idle unknown".split(" ");
const BACKS = "background surface canvas chrome popover raised hover selected".split(" ");

test("the marks of a run reach 3:1 on the surface", () => {
  for (const mode of ["light", "dark"] as const) {
    const file = new URL(`../../mods/bakers/themes/bakers-${mode}.json`, import.meta.url);
    const { surface, muted } = JSON.parse(readFileSync(file, "utf8")).colors;
    const own: Record<string, string> = ownColors[mode];
    for (const color of [own.run_running, own.run_attention, own.run_waiting, muted])
      expect(ratio(color, surface)).toBeGreaterThanOrEqual(3);
  }
});

test("the ratio is WCAG's", () => {
  expect(ratio("#000000", "#ffffff")).toBeCloseTo(21, 5);
  expect(ratio("#777777", "#ffffff")).toBeCloseTo(4.48, 2);
});

for (const mode of ["light", "dark"] as const)
  test(`bakers-${mode}: every text reaches 4.5:1`, () => {
    const file = new URL(`../../mods/bakers/themes/bakers-${mode}.json`, import.meta.url);
    const theme = JSON.parse(readFileSync(file, "utf8"));
    const c: Record<string, string> = { background: theme.background, ...theme.colors };
    const own: Record<string, string> = ownColors[mode];
    const pairs: [string, string, string][] = [
      ...TEXTS.flatMap((t) => BACKS.map((b): any => [`${t} on ${b}`, c[t], c[b]])),
      ["solid_foreground on solid", c.solid_foreground, c.solid],
      ["accent_foreground on accent", c.accent_foreground, c.accent],
      ["foreground on selection", c.foreground, theme.selection],
      ["terminal text", theme.foreground, theme.background],
      ...theme.ansi.map((color: string, i: number) => [`ansi ${i}`, color, theme.background]),
      ["state_ink on state_review", own.state_ink, own.state_review],
      ["state_ink on state_done", own.state_ink, own.state_done],
    ];
    const tints = Object.keys(own).filter((k) => k.endsWith("_tint"));
    expect(tints).toHaveLength(5);
    for (const tint of tints) {
      const ink = tint.replace(/_tint$/, "_ink");
      pairs.push([`${ink} on ${tint}`, own[ink], own[tint]]);
    }
    const low = pairs
      .map(([name, text, back]) => ({ name, got: ratio(text, back) }))
      .filter((p) => p.got < 4.5)
      .map((p) => `${p.name}: ${p.got.toFixed(2)}`);
    expect(low).toEqual([]);
  });
