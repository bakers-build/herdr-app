// When a picture of the window counts (once it stands still), and when two sides look the same.

const same = (a: Uint8Array, b: Uint8Array) => Buffer.compare(a, b) === 0;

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
