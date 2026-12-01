import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { belowFloor, notMeasured, readReports, totals } from "../scripts/check/coverage";

const lcov = [
  "TN:",
  "SF:mods/a.js",
  "FNF:4",
  "FNH:3",
  "LF:10",
  "LH:9",
  "end_of_record",
  "TN:",
  "SF:mods/b.js",
  "FNF:0",
  "FNH:0",
  "LF:10",
  "LH:7",
  "end_of_record",
].join("\n");

test("totals sums lines and functions over every file", () => {
  expect(totals(lcov)).toEqual({ lines: 16 / 20, functions: 3 / 4 });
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

test("readReports joins both runs and fails without the prototype's", () => {
  const dir = mkdtempSync(join(tmpdir(), "coverage-"));
  try {
    mkdirSync(join(dir, "coverage/flockbook"), { recursive: true });
    writeFileSync(join(dir, "coverage/lcov.info"), "SF:a\nLF:2\nLH:2\nend_of_record");
    writeFileSync(join(dir, "coverage/flockbook/lcov.info"), "SF:b\nLF:2\nLH:1\nend_of_record");
    expect(totals(readReports(dir)).lines).toBe(0.75);
    rmSync(join(dir, "coverage/flockbook/lcov.info"));
    expect(() => readReports(dir)).toThrow("missing coverage/flockbook/lcov.info");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
