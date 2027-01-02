// What the part "Error log" of a run says (run/presenter/log.js).
import { expect, test } from "bun:test";
import "../harness";

const { logPart }: any = await import("../../mods/bakers/run/presenter/log.js");

test("a log nobody has asked for yet is being read; only one that is not there is none", () => {
  expect(logPart("read", null).note).toBe("Reading the error log...");
  expect(logPart("none", null).note).toBe("No error log");
});
