// shell/store: the Bakery's settings and the update check, in parity with mods/bakery/config.js.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { env, reset } from "../harness";

const store: any = await import("../../mods/bakers/shell/store.js");
const legacy: any = await import("../../mods/bakery/config.js");

const T0 = Date.UTC(2026, 11, 1, 9, 0, 0);
const HOUR = 60 * 60 * 1000;
const PATH = "/home/dev/.config/herdr-app/flockbook/config.json";
const UPDATE = { type: "update", state: "newer", latest: "2.0.0", current: "1.0.0" };
const helperAnswer = (...ls: unknown[]) => ({
  code: 0,
  stdout: [{ type: "header", protocol: 1 }, ...ls, { type: "end" }]
    .map((l) => JSON.stringify(l))
    .join("\n"),
  stderr: "",
});

beforeEach(() => {
  reset();
  setSystemTime(new Date(T0));
});
afterEach(() => {
  setSystemTime();
});

/** Runs the same scenario on the legacy config.js and on shell/store.js: same logs, same results. */
async function parity(setup: () => void, run: (m: any) => Promise<unknown>) {
  const side = async (m: any) => {
    reset();
    setup();
    const ret = await run(m);
    const { writes, shared, exec } = env.log;
    return { ret, writes, shared, exec };
  };
  const want = await side(legacy);
  const got = await side(store);
  expect(got).toEqual(want);
  expect(got).toMatchSnapshot();
}

test("no file: the defaults, and a write against no file", () =>
  parity(
    () => {},
    async (m) => [
      await m.loadConfig(),
      m.setting("status_row"),
      m.setting("summary_model"),
      m.configBad(),
      await m.setSetting("status_row", "hide"),
      m.setting("status_row"),
    ],
  ));

test("not JSON: the defaults, the file left alone", () =>
  parity(
    () => {
      env.files[PATH] = "{ oops";
    },
    async (m) => [
      await m.loadConfig(),
      m.configBad(),
      m.setting("text_size"),
      await m.setSetting("text_size", "large"),
    ],
  ));

test("unknown fields are kept on write; a value not among the choices is the default", () =>
  parity(
    () => {
      env.files[PATH] = '{"future_key": 3, "status_row": "sideways", "summary_model": "  m1  "}';
    },
    async (m) => [
      await m.loadConfig(),
      m.setting("status_row"),
      m.setting("summary_model"),
      await m.setSetting("text_size", "large"),
      m.setting("text_size"),
    ],
  ));

test("a write against a stale snapshot is read again and written once more, two failures give false", () =>
  parity(
    () => {
      let n = 0;
      env.files[PATH] = '{"status_row": "show"}';
      env.writeText = (p: string) => {
        if (n++ === 0) {
          env.files[p] = '{"status_row": "hide", "added": true}';
          throw new Error("changed meanwhile");
        }
        if (n > 2) throw new Error("again");
        return null;
      };
    },
    async (m) => [await m.setSetting("text_size", "small"), await m.setSetting("summaries", "on")],
  ));

test("a check_updates change clears bakery.update and bakery.update.at", () =>
  parity(
    () => {
      env.shared["bakery.update"] = UPDATE;
      env.shared["bakery.update.at"] = T0 - 1000;
      env.exec = async () => helperAnswer(UPDATE);
    },
    async (m) => [
      await m.setSetting("check_updates", false),
      m.updateShown(),
      await m.setSetting("check_updates", true),
      m.updateShown(),
    ],
  ));

test("pollUpdate asks at most once an hour", () =>
  parity(
    () => {
      env.shared["bakery.update"] = { ...UPDATE, latest: "1.5.0" };
      env.shared["bakery.update.at"] = T0 - 10 * 60 * 1000;
      env.exec = async () => helperAnswer(UPDATE);
    },
    async (m) => [
      await m.pollUpdate(),
      await m.pollUpdate(T0 + 50 * 60 * 1000 - 1),
      await m.pollUpdate(T0 + 50 * 60 * 1000),
      await m.pollUpdate(T0 + 50 * 60 * 1000 + 1),
    ],
  ));

test("pollUpdate with check_updates off does not ask and drops the line; a helper error is no line", () =>
  parity(
    () => {
      env.files[PATH] = '{"check_updates": false}';
      env.shared["bakery.update"] = UPDATE;
      env.exec = async () => ({ code: 127, stdout: "", stderr: "" });
    },
    async (m) => {
      await m.loadConfig();
      const off = await m.pollUpdate();
      env.files[PATH] = "{}";
      await m.loadConfig();
      return [off, await m.pollUpdate(T0 + 2 * HOUR)];
    },
  ));

test("dismissed: hidden at once, and the helper is told the version", () =>
  parity(
    () => {
      env.shared["bakery.update"] = UPDATE;
      env.exec = async () => helperAnswer();
    },
    async (m) => {
      const before = m.updateShown();
      await m.dismissUpdate();
      await m.dismissUpdate();
      return [before, m.updateShown(), m.updateDot()];
    },
  ));

test("the dot shows until updateSeen, and comes back for a newer version", () =>
  parity(
    () => {
      env.shared["bakery.update"] = UPDATE;
    },
    async (m) => {
      const dots = [m.updateDot()];
      m.updateSeen();
      m.updateSeen();
      dots.push(m.updateDot());
      env.shared["bakery.update"] = { ...UPDATE, latest: "2.1.0" };
      dots.push(m.updateDot());
      return dots;
    },
  ));

test('remote_helper keeps the literal "ask"', () => {
  expect(store.DEFAULTS.remote_helper).toBe("ask");
  expect(store.CHOICES.remote_helper).toEqual(["ask", "never"]);
  expect(store.setting("remote_helper")).toBe("ask");
  expect([store.DEFAULTS, store.CHOICES]).toEqual([legacy.DEFAULTS, legacy.CHOICES]);
  expect([store.KEY_CONFIG, store.KEY_UPDATE, store.KEY_UPDATE_AT, store.KEY_UPDATE_SEEN]).toEqual([
    "bakery.config",
    "bakery.update",
    "bakery.update.at",
    "bakery.update.seen",
  ]);
  expect(store.configPath()).toBe(PATH);
  expect(store.parseConfig("[1]")).toEqual(legacy.parseConfig("[1]"));
  expect([store.DEFAULTS, store.CHOICES, store.parseConfig("[1]")]).toMatchSnapshot();
});

test("turning check_updates on asks the helper before setSetting returns", async () => {
  env.exec = async () => helperAnswer(UPDATE);
  expect(await store.setSetting("check_updates", true)).toBe(true);
  expect(env.log.exec.map(([, argv]: any) => argv[0])).toEqual(["update-check"]);
  expect(env.shared["bakery.update"]).toEqual(UPDATE);
});
