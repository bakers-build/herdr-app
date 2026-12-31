import { expect, test } from "bun:test";

const format: any = await import("../../mods/bakers/core/format.js");

test("utf8Bytes counts the UTF-8 bytes of a text, by code point", () => {
  expect(format.utf8Bytes("")).toBe(0);
  expect(format.utf8Bytes("abc")).toBe(3);
  expect(format.utf8Bytes("ä")).toBe(2);
  expect(format.utf8Bytes("€")).toBe(3);
  expect(format.utf8Bytes("😀")).toBe(4);
  expect(format.utf8Bytes("ä".repeat(1536))).toBe(3072);
});

test("duration: hours and minutes; nothing for an unknown or negative one", () => {
  const min = 60_000;
  expect([65 * min, 120 * min, 5 * min, 20_000].map(format.duration)).toEqual([
    "1h 5m",
    "2h",
    "5m",
    "under a minute",
  ]);
  expect([null, Number.NaN, -min].map(format.duration)).toEqual(["", "", ""]);
});

test("seconds: whole Unix seconds of what the server tells; null when absent", () => {
  expect(format.seconds("2026-12-31T10:00:00.900+00:00")).toBe(1798711200);
  expect(format.seconds(1798711200)).toBe(1798711200);
  expect(format.seconds(null)).toBeNull();
});

test("dateTime: the local date and time; nothing when unknown", () => {
  expect(format.dateTime(new Date(2026, 6, 1, 9, 5).getTime())).toBe("2026-07-01 09:05");
  expect(format.dateTime(null)).toBe("");
});
