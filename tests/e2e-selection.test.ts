import { expect, test } from "bun:test";
import { ranTests, selection, testArgs } from "./e2e/selection";

const files = ["app.e2e.test.ts", "layout.e2e.test.ts"];

test("without arguments every window test runs", () => {
  expect(selection([], files)).toEqual({ files, name: null });
});

test("a file by its short name, its name or its path, and a test by its name", () => {
  for (const f of ["layout", "layout.e2e.test.ts", "tests/e2e/layout.e2e.test.ts"])
    expect(selection([f, "-t", "a (b)"], files)).toEqual({
      files: ["layout.e2e.test.ts"],
      name: "a (b)",
    });
  expect(selection(["layout"], files)).toEqual({ files: ["layout.e2e.test.ts"], name: null });
  expect(selection(["-t", "x"], files)).toEqual({ files, name: "x" });
  expect(selection(["-t", "x", "app"], files)).toEqual({ files: ["app.e2e.test.ts"], name: "x" });
});

test("what cannot be selected is refused with what can", () => {
  expect(() => selection(["nope"], files)).toThrow(/nope.*app.*layout/s);
  expect(() => selection(["-t"], files)).toThrow(/-t/);
  expect(() => selection(["-t", ""], files)).toThrow(/-t/);
  expect(() => selection(["--watch"], files)).toThrow(/--watch/);
  expect(() => selection(["app", "layout"], files)).toThrow(/one file/);
});

test("the test's name is taken literally", () => {
  const args = testArgs({ files: ["app.e2e.test.ts"], name: "a (b)" }, "/tmp/r.xml");
  const pattern = new RegExp(args[args.indexOf("-t") + 1]);
  expect(pattern.test("x a (b) y")).toBe(true);
  expect(pattern.test("a b")).toBe(false);
  expect(args.some((a) => a.endsWith("tests/e2e/app.e2e.test.ts"))).toBe(true);
  expect(args).toContain("--reporter-outfile=/tmp/r.xml");
  expect(testArgs({ files, name: null }, "/tmp/r.xml")).not.toContain("-t");
});

test("only tests that were not skipped have run", () => {
  const skipped = `<testcase name="s"><skipped /></testcase>`;
  expect(
    ranTests(
      `<testsuites><testsuite><testcase name="a" time="1" />${skipped}${skipped}</testsuite></testsuites>`,
    ),
  ).toBe(1);
  expect(ranTests(`<testsuites tests="0"></testsuites>`)).toBe(0);
});
