// chat/repository: what the chat reads. The helper's reads of an agent (docs/protocol.md), the Claude Code
// session log a run that has ended left in its agent home (its terminal is gone, so the chat has nothing
// else to show), and how full the agent's context window is, from that log's token use or Claude Code's /context.
import { exec, readTextFile, home } from "herdr";
import { call, cachePath } from "../core/helper.js";
import { chatRows, parseContext, parseLog } from "./model.js";

// The commands, with the cache file the sidecar keeps.
/** @param {string} terminal @param {string | null} [cursor] */
export const feed = (terminal, cursor) =>
  call("feed", [
    "--terminal",
    terminal,
    "--cache",
    cachePath(),
    ...(cursor ? ["--cursor", cursor] : []),
  ]);
/** @param {string} terminal @param {string | number} before @param {string} path */
export const older = (terminal, before, path) =>
  call("feed", ["--terminal", terminal, "--before", String(before), "--path", path]);
/** @param {string} terminal */
export const status = (terminal) =>
  call("status", ["--terminal", terminal, "--cache", cachePath()]);
// `answers` (the `answer` format, the answers so far): the card's `blocked` also checks the own answers.
// `question` (full question kept from an earlier `--all`): lets `card` re-check `blocked` without sending keys.
/** @param {string} terminal @param {boolean} [all] @param {unknown} [answers] @param {unknown} [question] */
export const card = (terminal, all = false, answers = null, question = null) =>
  call("card", [
    "--terminal",
    terminal,
    ...(all ? ["--all"] : []),
    ...(answers ? ["--answers", JSON.stringify(answers)] : []),
    ...(question ? ["--question", JSON.stringify(question)] : []),
    "--cache",
    cachePath(),
  ]);
// A Claude Code terminal's "/" commands (read from files; nothing goes to the agent).
/** @param {string} terminal */
export const commands = (terminal) =>
  call("commands", ["--terminal", terminal, "--cache", cachePath()]);
// What each agent's last turn did, by rules, from its log (docs/protocol.md, glance). Every agent on this
// machine in one call; nothing goes to an agent.
export const glance = () => call("glance", ["--cache", cachePath()]);
// Two lines about one agent's last turn, by that agent's small model (docs/protocol.md, summary). The helper
// refuses unless the setting Summaries is on.
// The models a program (claude, codex, pi) can run for a summary, for the settings' list. Nothing of an agent is read.
/** @param {string} by */
export const summaryModels = (by) => call("summary-models", ["--by", by]);
// How many times a model ran for a summary since each time in `since` (ms), and how much text went and came
// (docs/protocol.md, summary-usage). It reads the helper's count; nothing is sent.
/** @param {number[]} since */
export const summaryUsage = (since) =>
  call("summary-usage", ["--cache", cachePath(), ...since.flatMap((s) => ["--since", String(s)])]);
/** @param {string} terminal */
export const summary = (terminal) =>
  call("summary", ["--terminal", terminal, "--cache", cachePath()]);

/**
 * The newest session log of the ticket's worktree (its branch names the folder), or null.
 * @param {string | null | undefined} branch
 * @returns {Promise<string | null>}
 */
export async function findLog(branch) {
  if (!branch) return null;
  const slug = branch.replace(/[/.]/g, "-");
  const r = await exec(
    "sh",
    [
      "-c",
      'ls -t "$1"/.cache/bakers/agent-homes/*/*/projects/*"$2"/*.jsonl 2>/dev/null | head -1',
      "sh",
      home(),
      slug,
    ],
    { timeout: 8000 },
  );
  const path = String(r.stdout ?? "").trim();
  return path || null;
}

/** @param {string} path */
export async function readLog(path) {
  return parseLog(await readTextFile(path));
}

/** @param {string} path */
export async function readChatRows(path, ended = false) {
  return chatRows(await readTextFile(path), ended);
}

/** @param {number} n */
const K = (n) => (n >= 1e6 ? `${Math.round(n / 1e5) / 10}M` : `${Math.round(n / 1000)}K`);

/**
 * { used, window, pct, model, usedText, windowText } from the end of the log, or null.
 * @param {string | null | undefined} path
 */
export async function contextOf(path) {
  if (!path) return null;
  const r = await exec("tail", ["-c", "400000", path], { timeout: 5000 });
  const lines = String(r.stdout ?? "").split("\n");
  for (let i = lines.length - 1; i >= 0; i--) {
    if (!lines[i].includes('"usage"')) continue;
    let e;
    try {
      e = JSON.parse(lines[i]);
    } catch {
      continue;
    }
    const u = e?.message?.usage;
    if (!u) continue;
    const used =
      (u.input_tokens ?? 0) +
      (u.cache_read_input_tokens ?? 0) +
      (u.cache_creation_input_tokens ?? 0);
    const model = e.message.model ?? null;
    const window = /\[1m\]/i.test(model ?? "") || used > 200000 ? 1000000 : 200000;
    return {
      used,
      window,
      pct: Math.min(100, Math.round((used / window) * 100)),
      model,
      usedText: K(used),
      windowText: K(window),
    };
  }
  return null;
}

/** @param {unknown} path */
export function sessionOf(path) {
  const m = String(path ?? "").match(/^(.*)\/projects\/[^/]+\/([0-9a-f-]+)\.jsonl$/i);
  return m ? { home: m[1], sid: m[2] } : null;
}

/**
 * @param {string | null | undefined} path
 * @param {string | null | undefined} cwd
 */
export async function contextReport(path, cwd) {
  const s = sessionOf(path);
  if (!s || !cwd) return null;
  const script =
    'cd "$1" && CLAUDE_CONFIG_DIR="$2" claude -p --resume "$3" --fork-session --no-session-persistence "/context" --output-format json';
  const r = await exec("sh", ["-c", script, "sh", cwd, s.home, s.sid], { timeout: 90000 });
  let out;
  try {
    out = JSON.parse(r.stdout);
  } catch {
    return { error: (r.stderr || r.stdout || "no answer").trim().slice(0, 200) };
  }
  const rep = parseContext(out?.result);
  return rep ?? { error: "Claude Code's /context gave no numbers." };
}

/**
 * The session's working folder, from the start of its log.
 * @param {string} path
 */
export async function cwdOf(path) {
  const r = await exec(
    "sh",
    ["-c", 'head -c 300000 "$1" | grep -o \'"cwd":"[^"]*"\' | head -1', "sh", path],
    { timeout: 5000 },
  );
  return String(r.stdout ?? "").match(/"cwd":"([^"]*)"/)?.[1] ?? null;
}
