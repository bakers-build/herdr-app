// machine/entries: the `hc machine` calls and what herdr-core answers.
import { beforeEach, expect, test } from "bun:test";
import { env, reset } from "../harness";

const { addEntry, listEntries, removeEntry, renameEntry, wordsOf }: any = await import(
  "../../mods/bakers/machine/entries.js"
);

beforeEach(reset);

const refuse = (kind: string, message: string, hint = "") => ({
  code: 1,
  stdout: "",
  stderr: JSON.stringify({ error: { kind, message, hint } }),
});
const calls = () => env.calls.filter((c) => c.fn === "hc").map((c) => c.args[0]);

test("the entries as herdr-core lists them, bare or under machines", async () => {
  const row = { name: "worker", target: "cw@fw", via: false, id: "core1", state: "connected" };
  for (const answer of [[row], { machines: [row] }]) {
    env.hc = () => ({ code: 0, stdout: JSON.stringify(answer), stderr: "" });
    expect(await listEntries()).toEqual([{ ...row, why: null }]);
  }
});

test("a list that failed or is unreadable throws: nothing may be concluded from it", async () => {
  env.hc = () => ({ code: 1, stdout: "", stderr: "no server" });
  await expect(listEntries()).rejects.toThrow("no server");
  env.hc = () => ({ code: 0, stdout: "{}", stderr: "" });
  await expect(listEntries()).rejects.toThrow();
});

test("an entry is added through the command, without --install", async () => {
  expect(await addEntry("fw", "ssh -T x")).toEqual({ ok: true });
  expect(calls()).toEqual([["machine", "add", "--name", "fw", "--via", "ssh -T x", "--json"]]);
});

test("a core that is already added names its entry", async () => {
  env.hc = () => refuse("already_added", "that core is already added as worker");
  expect(await addEntry("fw", "x")).toMatchObject({
    ok: false,
    kind: "already_added",
    as: "worker",
  });
  env.hc = () =>
    refuse(
      "already_added",
      "ssh -T x answers as worker's core: it looks like a copy of worker",
      "h",
    );
  expect(await addEntry("fw", "x")).toMatchObject({ as: "worker", hint: "h" });
});

test("an answer that is no JSON, or none at all, is a failure in its own words", async () => {
  env.hc = () => ({ code: 1, stdout: "", stderr: "boom\n" });
  expect(await addEntry("fw", "x")).toEqual({
    ok: false,
    kind: "failed",
    message: "boom",
    hint: "",
    as: null,
  });
  env.hc = () => Promise.reject(new Error("hc is gone"));
  expect(await addEntry("fw", "x")).toMatchObject({ kind: "failed", message: "hc is gone" });
});

test("remove and rename say why they failed", async () => {
  await removeEntry("fw");
  await renameEntry("fw", "fw-2");
  expect(calls()).toEqual([
    ["machine", "rm", "fw"],
    ["machine", "rename", "fw", "fw-2"],
  ]);
  env.hc = () => refuse("not_found", "no machine fw");
  await expect(removeEntry("fw")).rejects.toThrow("no machine fw");
});

test("herdr-core's words as a reason the user can act on", () => {
  const at = { user: "cw", host: "bb-x", port: null };
  const say = (kind: string, message: string, hint = "") =>
    wordsOf({ kind, message, hint }, at, "fw");
  expect(say("needs_login", "Permission denied")).toBe("It does not let you in as cw");
  expect(say("unreachable", "Host key verification failed.")).toBe(
    "Its host key is not the one the private network reports",
  );
  expect(say("needs_update", "too old")).toBe(
    "Its herdr-core is too old. Run: hc machine update fw",
  );
  expect(say("failed", "herdr-core is not installed there", "add --install")).toBe(
    "herdr-core is not installed there. Run: hc machine add cw@bb-x --install",
  );
  expect(say("unreachable", "No route to host")).toBe("No route to host");
  expect(say("unreachable", "")).toBe("Herdr cannot reach it");
});
