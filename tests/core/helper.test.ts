// core/helper: the Flockbook helper's transport, and its parity with the Bakery's sidecar.js.
import { beforeEach, expect, test } from "bun:test";
import { env, reset } from "../harness";

const helper: any = await import("../../mods/bakers/core/helper.js");
const legacy: any = await import("../../mods/bakery/sidecar.js");

beforeEach(() => {
  reset();
  helper.forgetCommands();
  legacy.forgetCommands();
});

const lines = (...xs: unknown[]) => xs.map((x) => JSON.stringify(x)).join("\n");
const answer = (stdout: string, code = 0, stderr = "") => ({ code, stdout, stderr });
const HEADER = { type: "header", protocol: 1 };
const END = { type: "end" };

test("call runs the helper with --home last", async () => {
  env.exec = async () => answer(lines(HEADER, END));
  await helper.call("feed", ["--terminal", "t7"]);
  expect(env.log.exec).toEqual([
    [
      "/home/dev/.config/herdr-app/flockbook/bin/flockbook-modfeed",
      ["feed", "--terminal", "t7", "--home", "/home/dev/.config/herdr-app"],
      undefined,
    ],
  ]);
});

test('an answer without header or end is the error "The Flockbook sidecar did not answer: <stderr>"', async () => {
  env.exec = async () => answer(lines(HEADER), 1, "  boom\n");
  const a = await helper.call("feed");
  expect(a.error).toEqual({
    code: "sidecar",
    message: "The Flockbook sidecar did not answer: boom",
  });
});

test("exit 127 is no-sidecar", async () => {
  env.exec = async () => answer("", 127);
  expect((await helper.call("feed")).error).toEqual({
    code: "no-sidecar",
    message: "The Flockbook sidecar did not answer: exit 127",
  });
});

test("another protocol says both numbers", async () => {
  env.exec = async () => answer(lines({ type: "header", protocol: 2 }, END));
  expect((await helper.call("feed")).error).toEqual({
    code: "protocol",
    message: "The sidecar speaks protocol 2; this mod needs 1. Update both together.",
  });
});

test("hasCommand asks version once and asks again after a failure", async () => {
  env.exec = async () => answer("", 127);
  expect(await helper.hasCommand("feed")).toBe(false);
  env.exec = async () => answer(lines(HEADER, { type: "version", commands: ["feed"] }, END));
  expect(await helper.hasCommand("feed")).toBe(true);
  expect(await helper.hasCommand("phone")).toBe(false);
  expect(env.log.exec.map(([, argv]) => argv[0])).toEqual(["version", "version"]);
});

test("sidecarPath and cachePath live under the app home", () => {
  expect([helper.sidecarPath(), helper.cachePath(), helper.PROTOCOL]).toEqual([
    "/home/dev/.config/herdr-app/flockbook/bin/flockbook-modfeed",
    "/home/dev/.config/herdr-app/flockbook/cache.json",
    1,
  ]);
});

// stdout, exit and throw cases, each answered by both helpers.
const CASES: Record<string, () => unknown> = {
  "a full answer": () => answer(lines(HEADER, { type: "row", n: 1 }, { type: "odd" }, END)),
  "blank and broken lines are skipped": () =>
    answer(`\n  \nnot json\n${lines(HEADER, { type: "row" }, END)}\n`),
  "an error line inside a full answer": () =>
    answer(lines(HEADER, { type: "error", code: "x", message: "no such terminal" }, END)),
  "an error line without an end": () =>
    answer(lines(HEADER, { type: "error", code: "x", message: "half" })),
  "no end, stderr says why": () => answer(lines(HEADER), 1, " broke \n"),
  "no header, no stderr": () => answer(lines(END), 2),
  "exit 127": () => answer("", 127),
  "nothing at all": () => undefined,
  "another protocol": () => answer(lines({ type: "header", protocol: 3 }, END)),
  "exec throws": () => {
    throw new Error("spawn failed");
  },
};

test("each answer equals mods/bakery/sidecar.js call's", async () => {
  const out: Record<string, unknown> = {};
  for (const [name, reply] of Object.entries(CASES)) {
    const run = async (m: any) => {
      reset();
      env.exec = reply as any;
      return { answer: await m.call("feed", ["--x", "--home"]), exec: env.log.exec };
    };
    const want = await run(legacy);
    const got = await run(helper);
    expect([name, got]).toEqual([name, want]);
    out[name] = got.answer;
  }
  expect(out).toMatchSnapshot();
});
