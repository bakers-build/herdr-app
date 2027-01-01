// Reads the pictures `herdr-app shot` writes, so that two can be compared point by point: 8 bits a
// channel, not interlaced, with or without an alpha channel.

import { inflateSync } from "node:zlib";

export type Picture = { width: number; height: number; channels: number; data: Uint8Array };

const SIGNATURE = "89504e470d0a1a0a";
/** Channels by the color type of a picture. */
const CHANNELS: Record<number, number> = { 2: 3, 6: 4 };

/** What the filters of a row take from: left, above, or the nearer of both and the corner. */
function paeth(a: number, b: number, c: number) {
  const p = a + b - c;
  const [x, y, z] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
  if (x <= y && x <= z) return a;
  return y <= z ? b : c;
}

/** Undoes each row's filter in place and returns the points without the rows' first bytes. */
function unfilter(raw: Uint8Array, width: number, height: number, channels: number): Uint8Array {
  const line = width * channels;
  const out = new Uint8Array(line * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (line + 1)];
    const from = y * (line + 1) + 1;
    const to = y * line;
    for (let x = 0; x < line; x++) {
      const a = x >= channels ? out[to + x - channels] : 0;
      const b = y ? out[to + x - line] : 0;
      const c = y && x >= channels ? out[to + x - line - channels] : 0;
      const guess = [0, a, b, (a + b) >> 1, paeth(a, b, c)][filter];
      if (guess === undefined) throw new Error(`a row has the filter ${filter}`);
      out[to + x] = raw[from + x] + guess;
    }
  }
  return out;
}

/** Null for what is no picture of this kind. */
export function decode(png: Uint8Array): Picture | null {
  const file = Buffer.from(png.buffer, png.byteOffset, png.byteLength);
  if (file.subarray(0, 8).toString("hex") !== SIGNATURE) return null;
  const parts: Buffer[] = [];
  let [width, height, channels] = [0, 0, 0];
  for (let at = 8; at < file.length; ) {
    const size = file.readUInt32BE(at);
    const body = file.subarray(at + 8, at + 8 + size);
    const type = file.toString("latin1", at + 4, at + 8);
    if (type === "IHDR") {
      [width, height] = [body.readUInt32BE(0), body.readUInt32BE(4)];
      channels = body[8] === 8 && body[12] === 0 ? (CHANNELS[body[9]] ?? 0) : 0;
      if (!channels) return null;
    }
    if (type === "IDAT") parts.push(body);
    at += size + 12;
  }
  return {
    width,
    height,
    channels,
    data: unfilter(inflateSync(Buffer.concat(parts)), width, height, channels),
  };
}
