// chat/repository and chat/commands: each helper read and write runs the helper with the argv the
// Bakery's sidecar.js gave it; chat/voice opens the links bk/voice.js opened.
import { beforeEach, expect, test } from "bun:test";
import { env, reset } from "../harness";

const repo: any = await import("../../mods/bakers/chat/repository.js");
const commands: any = await import("../../mods/bakers/chat/commands.js");
const voice: any = await import("../../mods/bakers/chat/voice.js");
const legacy: any = await import("../../mods/bakery/sidecar.js");
const legacyVoice: any = await import("../../mods/bakery/bk/voice.js");

beforeEach(reset);

const ANSWER = `${JSON.stringify({ type: "header", protocol: 1 })}\n${JSON.stringify({ type: "end" })}`;

// Each adapter with fixed args, both optional forms where it has them.
const CASES: [string, any, string, unknown[]][] = [
  ["feed", repo, "feed", ["t1"]],
  ["feed with a cursor", repo, "feed", ["t1", "c9"]],
  ["older", repo, "older", ["t1", 42, "/s/log.jsonl"]],
  ["status", repo, "status", ["t1"]],
  ["card", repo, "card", ["t1"]],
  ["card --all with answers and question", repo, "card", ["t1", true, [["a"]], { q: "Which?" }]],
  ["commands", repo, "commands", ["t1"]],
  ["glance", repo, "glance", []],
  ["summaryModels", repo, "summaryModels", ["claude"]],
  ["summaryUsage", repo, "summaryUsage", [[1000, 2000]]],
  ["summary", repo, "summary", ["t1"]],
  ["approve allow", commands, "approve", ["t1", "r1", true]],
  ["approve deny", commands, "approve", ["t1", "r1", false]],
  ["answer", commands, "answer", ["t1", "r1", [["Yes"], ["--home"]]]],
  ["send", commands, "send", ["t1", "hello"]],
  [
    "send with files and seen",
    commands,
    "send",
    ["t1", "look --home", ["/a.png", "/b.png"], { agent: "claude", path: "/s/log.jsonl" }],
  ],
  ["send with an empty seen", commands, "send", ["t1", "x", [], { agent: null, path: null }]],
  ["pasteImage", commands, "pasteImage", []],
  ["installHelper", commands, "installHelper", ["m1", "abc123"]],
  ["removeHelper", commands, "removeHelper", ["m1"]],
];

test("every helper adapter sends the argv sidecar.js sent", async () => {
  const out: Record<string, unknown> = {};
  for (const [name, m, fn, args] of CASES) {
    const run = async (mod: any) => {
      reset();
      env.exec = async () => ({ code: 0, stdout: ANSWER, stderr: "" });
      const answer = await mod[fn](...args);
      return { answer, exec: env.log.exec };
    };
    const want = await run(legacy);
    const got = await run(m);
    expect([name, got]).toEqual([name, want]);
    out[name] = got.exec;
  }
  expect(out).toMatchSnapshot();
});

test("toggleVoice opens the links bk/voice.js opened, and stops listening when open fails", async () => {
  const run = async (mod: any) => {
    reset();
    const seen: unknown[] = [];
    let focused = 0;
    const focus = () => focused++;
    seen.push(mod.provider(), mod.isListening());
    seen.push(await mod.toggleVoice(focus), mod.isListening());
    seen.push(await mod.toggleVoice(focus), mod.isListening());
    env.exec = async () => {
      throw new Error("no open");
    };
    seen.push(await mod.toggleVoice(focus), mod.isListening());
    env.shared["bakery.config"] = { file: { voice_provider: "superwhisper" }, bad: false };
    env.exec = async () => ({ code: 0, stdout: "", stderr: "" });
    seen.push(mod.provider(), await mod.toggleVoice(), mod.isListening());
    seen.push(await mod.toggleVoice(), mod.isListening());
    env.shared["bakery.config"] = { file: { voice_provider: "off" }, bad: false };
    seen.push(mod.provider(), await mod.toggleVoice(focus));
    return { seen, focused, exec: env.log.exec };
  };
  const want = await run(legacyVoice);
  const got = await run(voice);
  expect(got).toEqual(want);
  expect(voice.PROVIDERS).toEqual(legacyVoice.PROVIDERS);
  expect(got).toMatchSnapshot();
});
