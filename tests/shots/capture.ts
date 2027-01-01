// When a picture of the window counts (once it stands still), and when two sides look the same. The ring of a
// running dot never stands still, so what it covers does not count.

import { ownColors } from "../../mods/bakers/ui/tokens.js";
import { decode, type Picture } from "./png";

/** What a dialog leaves of the window's light behind it. */
const DIMMED = 0.65;
/** The dot's color in both modes, in front and behind a dialog. */
const RUNNING = [ownColors.light, ownColors.dark].flatMap(({ run_running }) =>
  [1, DIMMED].map((light) =>
    [1, 3, 5]
      .map((i) => Math.round(Number.parseInt(run_running.slice(i, i + 2), 16) * light))
      .reduce((color, c) => (color << 8) | c, 0),
  ),
);
/** How many points of the dot's color lie in one line through its middle: its edge is smoothed, so 6 to 8
 *  of 8. A 6 px dot in a badge has fewer, a bar more. */
const [LEAST, MOST] = [6, 8];
/** How far from its middle, or a point next to that, the ring goes. */
const RING = 10;

/** The picture's points with every running dot's ring painted over. */
function still({ width, height, channels, data }: Picture): Uint8Array {
  const out = Uint8Array.from(data);
  const color = (x: number, y: number) => {
    const at = (y * width + x) * channels;
    return (data[at] << 16) | (data[at + 1] << 8) | data[at + 2];
  };
  /** The points of one color in a line through x, y. */
  const line = (x: number, y: number, dx: number, dy: number) => {
    let n = 1;
    for (const way of [1, -1])
      for (
        let i = way;
        Math.abs(i) <= MOST && color(x + i * dx, y + i * dy) === color(x, y);
        i += way
      )
        n++;
    return n >= LEAST && n <= MOST;
  };
  for (let y = RING; y < height - RING; y++)
    for (let x = RING; x < width - RING; x++) {
      if (!RUNNING.includes(color(x, y)) || !line(x, y, 1, 0) || !line(x, y, 0, 1)) continue;
      for (let row = y - RING; row <= y + RING; row++)
        out.fill(0, (row * width + x - RING) * channels, (row * width + x + RING + 1) * channels);
    }
  return out;
}

function same(a: Uint8Array, b: Uint8Array): boolean {
  if (Buffer.compare(a, b) === 0) return true;
  const [p, q] = [decode(a), decode(b)];
  if (!p || !q || p.width !== q.width || p.height !== q.height) return false;
  return Buffer.compare(still(p), still(q)) === 0;
}

/**
 * Shoots until two pictures in a row are equal and returns the second; after `maxMs` the last one,
 * with `steady` false.
 */
export async function steady(
  shoot: () => Promise<Uint8Array>,
  o: { everyMs?: number; maxMs?: number } = {},
): Promise<{ png: Uint8Array; steady: boolean }> {
  const { everyMs = 500, maxMs = 15_000 } = o;
  const until = Date.now() + maxMs;
  let last = await shoot();
  while (Date.now() < until) {
    await Bun.sleep(everyMs);
    const png = await shoot();
    if (same(png, last)) return { png, steady: true };
    last = png;
  }
  return { png: last, steady: false };
}

/** The different pictures of `times` shots; over more than a second they hold both states of a
 *  blinking text cursor. */
export async function frames(
  shoot: () => Promise<Uint8Array>,
  o: { times?: number; everyMs?: number } = {},
): Promise<Uint8Array[]> {
  const { times = 5, everyMs = 300 } = o;
  const seen: Uint8Array[] = [];
  for (let i = 0; i < times; i++) {
    if (i > 0) await Bun.sleep(everyMs);
    const png = await shoot();
    if (!seen.some((s) => same(s, png))) seen.push(png);
  }
  return seen;
}

/** A picture both sides showed: the view did not change. Null when there is none. */
export const common = (before: Uint8Array[], after: Uint8Array[]): Uint8Array | null =>
  after.find((a) => before.some((b) => same(a, b))) ?? null;
