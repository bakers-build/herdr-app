// A run's status in words (run/presenter/dot.js).
import { expect, test } from "bun:test";
import "../harness";

const { dotOf }: any = await import("../../mods/bakers/run/presenter/dot.js");

const NOW = 1_800_000_000_000;
const MIN = 60_000;
const s = (name: string, o: any = {}) => ({ name, since: null, kind: null, seen: true, ...o });
const title = (status: any, why?: string) => dotOf(status, NOW, why).title;

test("a blocked one says what the agent asks for and, when it is known, since when", () => {
  expect(title(s("blocked", { kind: "question", since: NOW - 5 * MIN }))).toBe(
    "Blocked · Asked a question · 5m",
  );
  expect(title(s("blocked", { kind: "permission" }))).toBe("Blocked · Asks for permission");
  expect(title(s("blocked", { kind: "auth" }))).toBe("Blocked · Needs you to sign in");
  expect(title(s("blocked", { kind: "other" }))).toBe("Blocked · Waits for you");
  expect(title(s("blocked"))).toBe("Blocked · Waits for you");
});

test("a waiting one says for how long", () => {
  expect(title(s("waiting", { since: NOW - 12 * MIN }))).toBe("Waiting · idle for 12m");
});

test("an unknown one says why", () => {
  const why = "No live run terminal";
  expect(title(s("unknown", { seen: false }), why)).toBe("Unknown · No live run terminal");
  expect(title(s("unknown"), why)).toBe("Unknown · Its terminal reports no status");
});

test("the others say their name, and nothing has no dot", () => {
  expect(["working", "starting", "idle"].map((n) => title(s(n)))).toEqual([
    "Working",
    "Starting",
    "Idle",
  ]);
  expect(dotOf(s("idle"), NOW).state).toBe("idle");
  expect(dotOf(null, NOW)).toBeNull();
});
