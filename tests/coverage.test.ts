import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { belowFloor, notMeasured, readReports, totals } from "../scripts/check/coverage";

/** One lcov record: `hits[i]` is line i + 1's count. */
const record = (file: string, hits: number[], fnf = 0, fnh = 0) =>
  [
    "TN:",
    `SF:${file}`,
    `FNF:${fnf}`,
    `FNH:${fnh}`,
    ...hits.map((n, i) => `DA:${i + 1},${n}`),
    `LF:${hits.length}`,
    `LH:${hits.filter((n) => n > 0).length}`,
    "end_of_record",
  ].join("\n");

const lcov = [
  record("mods/a.js", [1, 1, 1, 1, 1, 1, 1, 1, 1, 0], 4, 3),
  record("mods/b.js", [1, 1, 1, 1, 1, 1, 1, 0, 0, 0]),
].join("\n");

test("totals sums lines and functions over every file", () => {
  expect(totals(lcov)).toEqual({ lines: 16 / 20, functions: 3 / 4 });
});

test("a file in both reports counts its lines once: a line hit in either run is hit", () => {
  const both = [
    record("mods/a.js", [1, 0, 0, 0], 3, 1),
    record("mods/a.js", [0, 2, 0, 0], 3, 2),
    record("mods/b.js", [1, 1], 1, 1),
  ].join("\n");
  expect(totals(both)).toEqual({ lines: 4 / 6, functions: 3 / 4 });
});

test("totals of an empty report is full coverage", () => {
  expect(totals("")).toEqual({ lines: 1, functions: 1 });
});

test("belowFloor names each measure under the floor with both numbers", () => {
  const out = belowFloor({ lines: 0.8, functions: 0.75 }, { lines: 0.8, functions: 0.9 });
  expect(out).toEqual(["functions: 75.00 % is below the floor of 90 %"]);
});

test("belowFloor is empty at or above the floor", () => {
  expect(belowFloor({ lines: 0.95, functions: 0.92 }, { lines: 0.92, functions: 0.92 })).toEqual(
    [],
  );
});

test("notMeasured names tracked source files the report does not list", () => {
  expect(notMeasured(lcov, ["mods/a.js", "mods/b.js", "mods/new.js"])).toEqual(["mods/new.js"]);
  expect(notMeasured(lcov, ["mods/a.js", "mods/b.js"])).toEqual([]);
});

test("readReports reads the one report and fails without it", () => {
  const dir = mkdtempSync(join(tmpdir(), "coverage-"));
  try {
    mkdirSync(join(dir, "coverage/bakery"), { recursive: true });
    writeFileSync(join(dir, "coverage/lcov.info"), record("a", [1, 1]));
    // A report a second run once wrote is not read.
    writeFileSync(join(dir, "coverage/bakery/lcov.info"), record("b", [1, 0]));
    expect(totals(readReports(dir)).lines).toBe(1);
    rmSync(join(dir, "coverage/lcov.info"));
    expect(() => readReports(dir)).toThrow("missing coverage/lcov.info");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
