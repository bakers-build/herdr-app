// bk/context: what the reply box shows above itself (Tern style): how full the agent's context window
// is, read from the last answer's token use in its Claude Code session log, and the models and effort
// levels the pickers offer (Claude Code's /model and /effort).
import { exec } from "herdr";

/** @type {[string, string][]} */
export const MODELS = [
  ["claude-fable-5-1", "Fable 5.1"],
  ["claude-opus-5-5", "Opus 5.5"],
  ["claude-sonnet-5-5", "Sonnet 5.5"],
  ["claude-haiku-5-5", "Haiku 5.5"],
];
export const EFFORTS = ["low", "medium", "high", "xhigh", "max"];

/** @param {unknown} id */
export const modelName = (id) =>
  MODELS.find(([m]) => String(id ?? "").startsWith(m))?.[1] ??
  (id ? String(id).replace(/^claude-/, "") : "Model");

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

// Claude Code's own /context for a run's session, read-only: a forked, unsaved copy of the session in
// its worktree and agent home (no model call, nothing written; checked on 2026-11-30: the log keeps
// its checksum). The exact numbers the overlay shows; cached per session for the bar's window size.
/** @param {string} s */
const KM = (s) => {
  const m = String(s)
    .trim()
    .match(/^([\d.]+)\s*([km]?)$/i);
  if (!m) return 0;
  const n = Number(m[1]);
  return m[2].toLowerCase() === "m" ? n * 1e6 : m[2].toLowerCase() === "k" ? n * 1e3 : n;
};

/** @param {unknown} md */
export function parseContext(md) {
  const text = String(md ?? "");
  const model = text.match(/\*\*Model:\*\*\s*([^\s]+)/)?.[1] ?? null;
  const tok = text.match(/\*\*Tokens:\*\*\s*([\d.]+[km]?)\s*\/\s*([\d.]+[km]?)\s*\((\d+)%\)/i);
  const cats = [];
  const part = text.split("### Estimated usage by category")[1]?.split("\n###")[0] ?? "";
  for (const line of part.split("\n")) {
    const m = line.match(/^\|\s*([^|]+?)\s*\|\s*([\d.]+[km]?)\s*\|\s*([\d.]+)%\s*\|/i);
    if (m && m[1] !== "Category")
      cats.push({ name: m[1], tokens: KM(m[2]), tokensText: m[2], pct: Number(m[3]) });
  }
  if (!tok) return null;
  return {
    model,
    used: KM(tok[1]),
    window: KM(tok[2]),
    usedText: tok[1],
    windowText: tok[2],
    pct: Number(tok[3]),
    categories: cats,
  };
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
