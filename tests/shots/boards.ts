// The boards of design/redesign/: their pictures and their places in the window of the shots.

import { readFileSync } from "node:fs";
import { join } from "node:path";

const DIR = join(import.meta.dir, "../../design/redesign");
const { boards } = JSON.parse(readFileSync(join(DIR, "html/canvas.json"), "utf8")) as {
  boards: Record<string, { w: number; h: number }>;
};

/** The one light board without the name of its dark one. */
const LIGHT: Record<string, string> = { "SHOP-41-run": "Main" };
const file = (name: string, dark: boolean) =>
  dark ? `Dark-${name}` : (LIGHT[name] ?? `Light-${name}`);

/** What the colors, text styles and components look like; no screen. */
const NO_SCREEN = "Tokens";

/** Every screen of the boards, by the name both its modes share. */
export const BOARDS = Object.keys(boards)
  .filter((f) => f.startsWith("Dark-"))
  .map((f) => f.slice("Dark-".length, -".dc.html".length))
  .filter((name) => name !== NO_SCREEN);

type Size = { width: number; height: number };
type Place = { x: number; y: number };

/** A board's picture, and the part of the window it shows: null for the whole, else around the overlay,
 *  which stands in the middle unless a scene says where. */
export function boardOf(name: string, dark: boolean) {
  const size = boards[`${file(name, dark)}.dc.html`];
  if (!size) throw new Error(`no board ${name}`);
  const { w: width, h: height } = size;
  return {
    png: join(DIR, "png", `${file(name, dark)}.png`),
    cut(window: Size, at?: Place) {
      if (width === window.width && height === window.height) return null;
      const middle = {
        x: Math.round((window.width - width) / 2),
        y: Math.round((window.height - height) / 2),
      };
      return { ...(at ?? middle), width, height };
    },
  };
}
