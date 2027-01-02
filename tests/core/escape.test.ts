// Esc while an overlay with a terminal is open: bound to close it, and handed back after.
import { beforeEach, expect, test } from "bun:test";
import { cx, env, reset, runs } from "../harness";

const esc: any = await import("../../mods/bakers/core/escape.js");
const { holdEscape, releaseEscape, escapeCloses, sendEscape } = esc;

const WHERE = "Terminal && !Input";
const CLOSE = { keystroke: "escape", action: "overlay.close", context: WHERE };
const SEND = { keystroke: "escape", action: "terminal.send_key:escape", context: WHERE };

beforeEach(() => {
  reset();
  esc._resetForTests();
});

/** What was bound, in order: of two for the same key Herdr takes the last. */
const bound = () =>
  env.calls.filter((c) => c.fn === "bind_keys").flatMap((c) => c.args[0] as unknown[]);
/** A cx whose Herdr refuses key bindings. */
const refusing = () =>
  Object.assign(cx(), {
    bind_keys() {
      throw new Error("no such context");
    },
  });

test("the first overlay binds Esc, a second one binds nothing more", () => {
  expect(bound()).toEqual([]);
  holdEscape(cx(), "o1");
  holdEscape(cx(), "o2");
  holdEscape(cx(), "o2");
  expect(bound()).toEqual([CLOSE]);
  expect(escapeCloses()).toBe(true);
});

test("the last overlay that closes hands Esc back, once; an unknown one does nothing", () => {
  holdEscape(cx(), "o1");
  holdEscape(cx(), "o2");
  releaseEscape(cx(), "o1");
  releaseEscape(cx(), "unknown");
  expect(bound()).toEqual([CLOSE]);
  releaseEscape(cx(), "o2");
  releaseEscape(cx(), "o2");
  expect(bound()).toEqual([CLOSE, SEND]);
});

test("an overlay that replaces another keeps Esc, whichever comes first", () => {
  holdEscape(cx(), "old");
  holdEscape(cx(), "new");
  releaseEscape(cx(), "old");
  expect(bound().at(-1)).toEqual(CLOSE);
  releaseEscape(cx(), "new");
  holdEscape(cx(), "newer");
  expect(bound().at(-1)).toEqual(CLOSE);
});

test("the user's own Esc in a terminal is what comes back", () => {
  env.keys = [
    { section: "app", keys: "escape", action: "app.help" },
    { section: "terminal", keys: "cmd-c", action: "terminal.paste" },
    { section: "terminal", keys: "escape", action: "terminal.copy" },
  ];
  holdEscape(cx(), "o1");
  releaseEscape(cx(), "o1");
  expect(bound()).toEqual([CLOSE, { ...SEND, action: "terminal.copy" }]);
});

test("when Herdr refuses the binding Esc goes to the agent, and nothing is handed back", () => {
  holdEscape(refusing(), "o1");
  expect(escapeCloses()).toBe(false);
  releaseEscape(cx(), "o1");
  expect(bound()).toEqual([]);
  holdEscape(cx(), "o2"); // the next one tries again
  expect(escapeCloses()).toBe(true);
});

test("when Herdr refuses to take Esc back the user is told, and the next overlay tries again", () => {
  holdEscape(cx(), "o1");
  releaseEscape(refusing(), "o1");
  expect(env.calls.filter((c) => c.fn === "notify").map((c: any) => c.args[0].title)).toEqual([
    "Esc does not reach the agents",
  ]);
  holdEscape(cx(), "o2");
  releaseEscape(cx(), "o2");
  expect(bound().at(-1)).toEqual(SEND);
});

test("Send Esc sends it to that terminal", () => {
  sendEscape("vps/t7");
  expect(runs()).toEqual([["terminal.send_key", { keys: "escape", terminal: "vps/t7" }]]);
});
