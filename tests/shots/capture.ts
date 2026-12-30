// When a picture of the window counts: once it stands still.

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
