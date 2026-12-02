// chat/presenter/feed keeps a chat's rows as the Bakery's feedstate.js does: the same `feed` and `feed --before`
// answers give the same returns and the same state. Its own cases move with the chat (Task 14).
import { expect, test } from "bun:test";

const now: any = await import("../../../mods/bakers/chat/presenter/feed.js");
const legacy: any = await import("../../../mods/bakery/feedstate.js");

const answer = (...lines: any[]) => ({ header: {}, end: {}, error: null, lines });
const fail = (code: string) => ({
  header: null,
  end: null,
  lines: [],
  error: { code, message: code },
});
const log = (cursor: string, path = "/l/a.jsonl", start: number | null = 40) => ({
  type: "log",
  agent: "claude",
  path,
  start,
  cursor,
  model: "claude-opus-5-5",
});
const row = (id: string) => ({ type: "row", id, k: "assistant", text: id });
const older = (start: number, path = "/l/a.jsonl") => ({ type: "older", path, start });

// Each step: a function of the module and the feed, its return kept beside the state after it.
const STEPS: ((m: any, f: any) => unknown)[] = [
  (m, f) => m.olderFrom(f),
  (m, f) => m.applyFeed(f, answer(log("1.5"), { type: "splice", at: 0 }, row("a1"), row("a2"))),
  (m, f) => m.applyFeed(f, answer(log("1.5"), { type: "unchanged" })),
  (m, f) => m.olderFrom(f),
  (m, f) => m.applyOlder(f, answer(older(20), row("o1"), row("a1")), 40),
  (m, f) => m.applyOlder(f, answer(older(10), row("o2")), 99),
  (m, f) => m.applyOlder(f, answer(older(10, "/l/b.jsonl"), row("o2")), 20),
  (m, f) => m.applyOlder(f, fail("read"), 20),
  (m, f) => m.applyFeed(f, answer(log("1.6"), { type: "splice", at: 1 }, row("a3"))),
  (m, f) => m.applyFeed(f, fail("core")),
  (m, f) => m.applyFeed(f, fail("core")),
  (m, f) => m.applyFeed(f, answer(log("1.6"), { type: "unchanged" })),
  (m, f) => m.applyOlder(f, answer(older(0), row("o0")), 20),
  (m, f) => m.olderFrom(f),
  (m, f) => m.applyFeed(f, answer(log("2.1"), { type: "splice", at: 9 }, row("a4"))),
  (m, f) => m.applyFeed(f, answer(log("2.2", "/l/a.jsonl", 0), { type: "splice", at: 0 })),
  (m, f) => m.applyFeed(f, answer(log("3.1", "/l/b.jsonl"), { type: "splice", at: 0 }, row("b1"))),
  (m, f) => m.applyFeed(f, fail("protocol")),
  (m, f) => m.applyFeed(f, answer({ ...log("1.1"), model: null, agent: null })),
  (m, f) => m.applyFeed(f, fail("no-sidecar")),
];

test("feed.js gives the returns and the state feedstate.js gives, answer by answer", () => {
  const run = (m: any) => {
    const f = m.emptyFeed("t1");
    return [structuredClone(f), ...STEPS.map((step) => [step(m, f), structuredClone(f)])];
  };
  const got = run(now);
  expect(got).toEqual(run(legacy));
  expect(got).toMatchSnapshot();
});
