// The text of an error log as it is kept and drawn (run/log.js).
import { expect, test } from "bun:test";
import "../harness";

const { cleaned, endOf }: any = await import("../../mods/bakers/run/log.js");

const lines = (n: number) => Array.from({ length: n }, (_, i) => `line ${i + 1}`);

test("color codes, titles and other control characters go, tabs and line breaks stay", () => {
  expect(cleaned("\x1b[31mError:\x1b[0m\tno\r\nnext\x07\x00")).toBe("Error:\tno\nnext");
  expect(cleaned("\x1b]0;title\x07a\x1b]8;;https://a.test\x1b\\b\x1b]8;;\x1b\\")).toBe("ab");
  expect(cleaned("\x1b[38;5;1ma\x1b(B\x1b[K\x1b=b\x9b1mc")).toBe("abc");
});

test("a code that never ends takes no other line with it", () => {
  expect(cleaned("a\x1b]0;title\nb\x1bPdata\nc\x1b[")).toBe("a\nb\nc");
});

test("a line written over by a lone carriage return is a line of its own", () => {
  expect(cleaned("10 %\r20 %\r\r\ndone")).toBe("10 %\n20 %\ndone");
});

test("a short log is drawn whole, without an empty line for its last line break", () => {
  expect(endOf("a\n\nb\n")).toEqual({ lines: ["a", "", "b"], cut: null });
});

test("of a long log the last 200 lines are drawn, and how many there are is said", () => {
  const end = endOf(`${lines(5310).join("\n")}\n`);
  expect(end.lines).toEqual(lines(5310).slice(-200));
  expect(end.cut).toBe("200 of 5,310 lines");
});

test("the number is grouped also where the engine does not, as Herdr's", () => {
  const own = Number.prototype.toLocaleString;
  Number.prototype.toLocaleString = function () {
    return String(this);
  };
  try {
    expect(endOf("a\n".repeat(1_234_567)).cut).toBe("200 of 1,234,567 lines");
  } finally {
    Number.prototype.toLocaleString = own;
  }
});

test("of long lines the last 16,000 characters are drawn", () => {
  const end = endOf(`first\n${"x".repeat(99_994)}`);
  expect(end.lines).toEqual(["x".repeat(16_000)]);
  expect(end.cut).toBe("16,000 of 100,000 characters");
});

test("a cut never leaves half a character", () => {
  const end = endOf(`${"😀".repeat(8000)}x`);
  expect(end.lines[0].startsWith("😀")).toBe(true);
});

test("a log of 1 MB is ready at once", () => {
  const raw = `\x1b[31m${"y".repeat(99)}\x1b[0m\r\n`.repeat(10_000);
  const began = performance.now();
  const end = endOf(cleaned(raw));
  expect(performance.now() - began).toBeLessThan(500);
  expect(end.lines.length).toBeLessThanOrEqual(200);
  expect(end.lines.join("\n").length).toBeLessThanOrEqual(16_000);
});
