import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { common, frames, steady } from "./shots/capture";
import { decode } from "./shots/png";
import { SCENES } from "./shots/scenes";

const bytes = (text: string) => new TextEncoder().encode(text);

test("steady returns the first picture that equals the one before it", async () => {
  const pictures = ["loading", "half", "done", "done", "later"];
  let shots = 0;
  const r = await steady(async () => bytes(pictures[shots++]), { everyMs: 1, maxMs: 1000 });
  expect(r.steady).toBe(true);
  expect(r.png).toEqual(bytes("done"));
  expect(shots).toBe(4);
});

test("steady gives the last picture when they never stop changing", async () => {
  let shots = 0;
  const r = await steady(async () => bytes(String(++shots)), { everyMs: 5, maxMs: 40 });
  expect(r.steady).toBe(false);
  expect(r.png).toEqual(bytes(String(shots)));
  expect(shots).toBeGreaterThan(1);
});

test("frames gives each different picture once, as a text cursor blinks", async () => {
  const pictures = ["on", "off", "off", "on"];
  let shots = 0;
  const seen = await frames(async () => bytes(pictures[shots++]), { times: 4, everyMs: 1 });
  expect(seen).toEqual([bytes("on"), bytes("off")]);
});

test("common finds the picture both sides showed, so a blink is no change", () => {
  expect(common([bytes("on")], [bytes("off"), bytes("on")])).toEqual(bytes("on"));
  expect(common([bytes("old")], [bytes("new"), bytes("new, off")])).toBeNull();
});

test("the scenes have names of their own that make file names", () => {
  const names = SCENES.map((s) => s.name);
  expect(new Set(names).size).toBe(names.length);
  for (const name of names) expect(name).toMatch(/^[a-z0-9-]+$/);
  for (const name of ["ticket", "project"]) expect(names).toContain(name);
});

/** A picture as `herdr-app shot` writes one: 64 x 32 points, painted by `at`. */
function png(at: (x: number, y: number) => string): Uint8Array {
  const [width, height] = [64, 32];
  const rows = Buffer.alloc(height * (width * 3 + 1)); // each row begins with its filter, 0
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      rows.write(at(x, y).slice(1), y * (width * 3 + 1) + 1 + x * 3, "hex");
  const part = (type: string, body: Buffer) => {
    const size = Buffer.alloc(4);
    size.writeUInt32BE(body.length);
    return Buffer.concat([size, Buffer.from(type), body, Buffer.alloc(4)]); // no one checks the sum
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 2], 8);
  const signature = Buffer.from("89504e470d0a1a0a", "hex");
  const data = part("IDAT", deflateSync(rows));
  return new Uint8Array(Buffer.concat([signature, part("IHDR", head), data]));
}
const GREEN = "#1fa94b";
/** How much of a point a round of `r` points around 20, 16 covers: its edge is smooth, as Herdr draws it. */
function covered(x: number, y: number, r: number): number {
  let n = 0;
  for (const i of [1, 3, 5, 7])
    for (const j of [1, 3, 5, 7]) if (Math.hypot(x + i / 8 - 20, y + j / 8 - 16) < r) n++;
  return n / 16;
}
const over = (top: string, ground: string, part: number) =>
  `#${[1, 3, 5]
    .map((i) => {
      const [a, b] = [top, ground].map((c) => Number.parseInt(c.slice(i, i + 2), 16));
      return Math.round(a * part + b * (1 - part))
        .toString(16)
        .padStart(2, "0");
    })
    .join("")}`;
/** A dot of `r` points, its ring `ring` points wide, and a mark beside it at 29, 16. */
const running = (ring: number, color = GREEN, mark = "#ffffff", r = 4) =>
  png((x, y) => {
    const ground = x === 29 && y === 16 ? mark : "#ffffff";
    return over(color, over("#a5ddb7", ground, covered(x, y, ring)), covered(x, y, r));
  });

test("a running dot's ring grows and fades: the picture stands still all the same", async () => {
  const rings = [5, 6, 7, 8];
  let shots = 0;
  const r = await steady(async () => running(rings[shots++]), { everyMs: 1, maxMs: 1000 });
  expect([r.steady, shots]).toEqual([true, 2]);
  expect(common([running(5)], [running(8)])).toEqual(running(8));
  shots = 0;
  const seen = await frames(async () => running(rings[shots++]), { times: 4, everyMs: 1 });
  expect(seen).toHaveLength(1);
});

test("nor does a ring count behind a dialog, which dims the window", () => {
  for (const dimmed of ["#146e31", "#278445"]) // light and dark, as in the pictures
    expect(common([running(5, dimmed)], [running(8, dimmed)])).toEqual(running(8, dimmed));
});

test("what else changes is a change: the dot's color, or anything beside it", () => {
  expect(common([running(5)], [running(5, "#e5343a")])).toBeNull();
  const marked = (r?: number) => running(0, GREEN, "#000000", r);
  expect(common([running(5)], [png(() => "#000000")])).toBeNull();
  // a still dot of 6 px, as in a badge, hides nothing beside it
  expect(common([running(0, GREEN, "#ffffff", 3)], [marked(3)])).toBeNull();
  const bar = (to: number) => png((x, y) => (x < to && y > 12 && y < 19 ? GREEN : "#ffffff"));
  expect(common([bar(30)], [bar(32)])).toBeNull(); // a bar of the same green is no dot
});

test("decode reads a picture's points, whatever filter its rows have", () => {
  const board = new URL("../design/redesign/png/Light-p1-threads.png", import.meta.url);
  const picture = decode(new Uint8Array(readFileSync(board)));
  if (!picture) throw new Error("no picture");
  const at = (x: number, y: number) => {
    const from = (y * picture.width + x) * picture.channels;
    return Buffer.from(picture.data.subarray(from, from + 3)).toString("hex");
  };
  expect([picture.width, picture.height]).toEqual([1440, 900]);
  expect([at(600, 600), at(2, 200), at(1100, 223)]).toEqual(["fffdf8", "f7f2e8", "e0d6c4"]);
  expect(decode(bytes("no picture"))).toBeNull();
});
