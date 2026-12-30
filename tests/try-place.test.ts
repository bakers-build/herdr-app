import { afterEach, expect, test } from "bun:test";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { bakersWrapper, checkSockets, placeOf, tryEnv } from "../scripts/try/place";

let tmp = "";
afterEach(() => {
  if (tmp) rmSync(tmp, { recursive: true, force: true });
  tmp = "";
});

test("each branch has one short folder of its own", () => {
  const a = placeOf("feat/a", {}, "/u");
  expect(placeOf("feat/a", {}, "/u")).toEqual(a);
  expect(placeOf("feat-a", {}, "/u").key).not.toBe(a.key);
  expect(a.key).toMatch(/^feat-a-[0-9a-f]{6}$/);
  expect(a.dir).toBe(`/u/.herdr-try/${a.key}`);
  expect(a.session).toBe(`try-${a.key.slice(-6)}`);
  expect(a.ref).toBe(`refs/herdr-try/${a.key}`);
  const long = placeOf("feat/herdrapp-67-a-very-long-branch-name", {}, "/u");
  expect(basename(long.dir).length).toBeLessThanOrEqual(23);
  for (const path of [a.record, a.code, a.home, a.socket, a.log, a.bin])
    expect(path).toStartWith(`${a.dir}/`);
});

test("the core's state follows XDG_STATE_HOME, else ~/.local/state", () => {
  const { session, coreState } = placeOf("main", {}, "/u");
  expect(coreState).toBe(`/u/.local/state/herdr-core/${session}`);
  expect(placeOf("main", { XDG_STATE_HOME: "/s" }, "/u").coreState).toBe(
    `/s/herdr-core/${session}`,
  );
});

test("the test window's environment holds nothing of the Herdr try was started in", () => {
  const place = placeOf("main", {}, "/u");
  const env = tryEnv(
    {
      HC_SESSION: "default",
      HC_SOCKET: "/everyday/hc.sock",
      HC_TERMINAL: "t1",
      HC_TERMINAL_ID: "x",
      HERDR_APP_HOME: "/everyday",
      HERDR_APP_ID: "herdr-app",
      BAKERS_HOME: "/b",
      HOME: "/u",
      PATH: "/usr/bin",
      GONE: undefined,
    },
    place,
    { herdr: "/h/herdr-app", core: "/c/hc" },
  );
  expect(env).toEqual({
    HC_SESSION: place.session,
    HC_SOCKET: place.socket,
    HERDR_APP_HOME: place.home,
    HERDR_APP_ID: "herdr-app-try",
    HERDR_APP_NO_UPDATE: "1",
    BAKERS_HOME: "/b",
    HOME: "/u",
    PATH: `${place.bin}:/h:/c:/usr/bin`,
  });
});

/** Runs the wrapper around a stub CLI that prints which core it would use, and its arguments. */
function wrapped(base: Record<string, string>, ...args: string[]) {
  tmp = mkdtempSync(join(tmpdir(), "try-"));
  const real = join(tmp, "it's bakers");
  const wrapper = join(tmp, "bakers");
  writeFileSync(
    real,
    // biome-ignore lint/suspicious/noTemplateCurlyInString: shell
    '#!/bin/sh\necho "${HC_SESSION-none}|${HC_SOCKET-none}"\nprintf "<%s>" "$@"\n',
  );
  writeFileSync(wrapper, bakersWrapper(real, base));
  chmodSync(real, 0o755);
  chmodSync(wrapper, 0o755);
  const env = { PATH: process.env.PATH, HC_SESSION: "try-1", HC_SOCKET: "/try/hc.sock" };
  const r = Bun.spawnSync([wrapper, ...args], { env });
  expect(r.stderr.toString()).toBe("");
  return r.stdout.toString();
}

test("the bakers CLI of the test window talks to the core try was started with", () => {
  expect(wrapped({ HC_SESSION: "mine", HC_SOCKET: "/my core/hc.sock" }, "a b", "c")).toBe(
    "mine|/my core/hc.sock\n<a b><c>",
  );
});

test("or to the everyday core when none was named", () => {
  expect(wrapped({}, "tools", '{"a": "it\'s"}')).toBe('none|none\n<tools><{"a": "it\'s"}>');
});

test("a home too deep for a socket is refused with the path", () => {
  expect(() => checkSockets(placeOf("main", {}, "/Users/dev"))).not.toThrow();
  const long = placeOf("main", {}, `/${"é".repeat(40)}`);
  expect(() => checkSockets(long)).toThrow(long.dir);
  // The longest socket is the one herdr-core's holder makes beside hc.sock.
  const spare = 103 - `${placeOf("main", {}, "/").dir}/hc.holder.12345678.sock`.length;
  const home = (bytes: number) => `/${"x".repeat(bytes - 1)}`;
  expect(() => checkSockets(placeOf("main", {}, home(spare)))).not.toThrow();
  expect(() => checkSockets(placeOf("main", {}, home(spare + 1)))).toThrow(/103/);
});
