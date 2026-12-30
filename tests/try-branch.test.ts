import { expect, test } from "bun:test";
import { pickBranch } from "../scripts/try/branch";

const all = [
  "main",
  "feat/herdrapp-6-a",
  "feat/herdrapp-66-b",
  "fix/herdrapp-7-x",
  "fix/herdrapp-7-x-2",
];

test("a ticket takes the branch that carries exactly its identifier, whatever the case", () => {
  expect(pickBranch("HERDRAPP-6", all)).toBe("feat/herdrapp-6-a");
  expect(pickBranch("herdrapp-66", all)).toBe("feat/herdrapp-66-b");
  expect(pickBranch("APP-6", ["feat/herdrapp-6-a", "feat/app-6"])).toBe("feat/app-6");
});

test("a branch's exact name takes that branch, also beside a longer one", () => {
  expect(pickBranch("main", all)).toBe("main");
  expect(pickBranch("fix/herdrapp-7-x", all)).toBe("fix/herdrapp-7-x");
  expect(pickBranch("herdrapp-7", [...all, "herdrapp-7"])).toBe("herdrapp-7");
});

test("several branches of a ticket are an error that names them all", () => {
  expect(() => pickBranch("HERDRAPP-7", all)).toThrow(/fix\/herdrapp-7-x\b.*fix\/herdrapp-7-x-2/s);
});

test("no branch is an error that names what was asked for", () => {
  expect(() => pickBranch("HERDRAPP-8", all)).toThrow(/HERDRAPP-8/);
  // part of a name is no match
  expect(() => pickBranch("feat/herdrapp", all)).toThrow(/feat\/herdrapp/);
});
