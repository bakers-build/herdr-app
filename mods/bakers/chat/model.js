// chat/model: the chat's pure parts. The helper's "changed" replies (what a refused write means), the models
// and effort levels the reply box's pickers offer (Claude Code's /model and /effort), Claude Code's /context
// text read as numbers, and a run's Claude Code session log read as chat rows.

/** The run's log shown as the chat (chat/state.js openRunLog).
 *  @typedef {{ path: string, live?: boolean, identifier?: string, title?: string, note?: string, waits?: boolean }} LogTarget */
/** A row of the chat: a JSON line of the sidecar's feed, read as it comes.
 *  @typedef {Record<string, any>} ChatRow */
/** One agent's feed state (feedstate.js emptyFeed).
 *  @typedef {{ address: string, rows: ChatRow[], tail: ChatRow[], older: ChatRow[], start: number | null,
 *    olderStart: number | null, first: boolean, cursor: string | null, path: string | null, agent: string | null,
 *    model: string | null, error: { code: string, message: string } | null, loaded: boolean, readAt?: number }} Feed */
/** Show in chat: the row to scroll to, once its log is loaded.
 *  @typedef {{ row: string, pages: number, path: string | null, since: number, failed?: boolean }} PendingJump */

// The sidecar's "changed" reply when another agent took the pane: nothing was sent.
export const AGENT_CHANGED = "Another agent is in this pane now. Nothing was sent.";
/** @typedef {{ result?: string, message?: string } | null | undefined} Done */
/** @param {Done} done */
export const agentChanged = (done) =>
  done?.result === "changed" && /another agent/i.test(done?.message ?? "");
// A gate stop after some keys of the answer went in: its own message must stay (AGENT_CHANGED says nothing was sent).
/** @param {Done} done */
export const keysMayBeIn = (done) =>
  agentChanged(done) && /some keys may already be in/i.test(done?.message ?? "");
// The same agent started a new conversation (`/clear`): nothing was sent; the chat reads the new log.
export const NEW_CONVERSATION =
  "The agent started a new conversation; the chat now shows it. Nothing was sent.";
/** @param {Done} done */
export const newConversation = (done) =>
  done?.result === "changed" && /new conversation/i.test(done?.message ?? "");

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

/** @param {string | { type?: string, text?: string }[] | null | undefined} content */
const textOf = (content) =>
  typeof content === "string"
    ? content
    : (content ?? [])
        .filter((c) => c?.type === "text")
        .map((c) => c.text)
        .join("\n");

/** @typedef {{ k: string, text: string } | ToolsRow} LogRow */
/** @typedef {{ k: "tools", tools: Record<string, number> }} ToolsRow */
/**
 * The log as chat rows, oldest first: { k: "prompt" | "user" | "agent" | "tools", text, tools }.
 * Tool calls in a row fold into one "tools" row with a count per tool.
 * @param {unknown} text
 * @returns {LogRow[]}
 */
export function parseLog(text) {
  /** @type {LogRow[]} */
  const rows = [];
  for (const line of String(text).split("\n")) {
    if (!line.trim()) continue;
    let e;
    try {
      e = JSON.parse(line);
    } catch {
      continue;
    }
    if (e.type !== "user" && e.type !== "assistant") continue;
    const content = e.message?.content;
    if (e.type === "user") {
      if (Array.isArray(content) && content.every((c) => c?.type === "tool_result")) continue;
      const t = textOf(content).trim();
      // Text Claude Code adds as a user turn (a loaded skill, a command's output) is not the developer's.
      if (
        !t ||
        (rows.length &&
          (/^Base directory for this skill:/.test(t) || /^<[a-z-]+>/.test(t) || e.isMeta))
      )
        continue;
      rows.push({ k: rows.length ? "user" : "prompt", text: t });
      continue;
    }
    for (const c of Array.isArray(content) ? content : []) {
      if (c?.type === "text" && c.text.trim()) rows.push({ k: "agent", text: c.text.trim() });
      if (c?.type === "tool_use") {
        const last = rows.at(-1);
        let row = /** @type {ToolsRow} */ (last);
        if (last?.k !== "tools") {
          rows.push({ k: "tools", tools: {} });
          row = /** @type {ToolsRow} */ (rows.at(-1));
        }
        row.tools[c.name] = (row.tools[c.name] ?? 0) + 1;
      }
    }
  }
  return rows;
}

/** @param {string} n */
const toolName = (n) => n.replace(/^mcp__[a-z0-9-]+__/i, "");
/** @param {Record<string, number>} tools */
export const toolsLine = (tools) =>
  Object.entries(tools)
    .map(([n, c]) => (c > 1 ? `${toolName(n)} ×${c}` : toolName(n)))
    .join(" · ");

// The log as the chat's own rows (the helper's `feed` row format, docs/protocol.md): user, assistant
// and tools rows with chips (one per tool, its calls with summary, output and error). For a run
// whose terminal is gone, so Bakery's chat can draw it as it draws a live one.
/** @param {string} name */
const SYMBOL = (name) =>
  /^Bash$/i.test(name)
    ? "terminal"
    : /^(Read|Edit|Write|MultiEdit|NotebookEdit)$/.test(name)
      ? "doc.text"
      : /^(Grep|Glob|WebSearch|ToolSearch)$/.test(name)
        ? "magnifyingglass"
        : "wrench";
/** @type {Record<string, (n: number) => string>} */
const VERB = {
  Bash: (n) => (n > 1 ? `Ran ${n} commands` : "Ran a command"),
  Read: (n) => (n > 1 ? `Read ${n} files` : "Read a file"),
  Edit: (n) => (n > 1 ? `Edited ${n} files` : "Edited a file"),
  Write: (n) => (n > 1 ? `Wrote ${n} files` : "Wrote a file"),
};
/** @param {Record<string, any> | null | undefined} input */
const summaryOf = (input) =>
  String(
    input?.command ??
      input?.file_path ??
      input?.pattern ??
      input?.query ??
      input?.skill ??
      input?.description ??
      "",
  )
    .split("\n")[0]
    .slice(0, 200);
/** @param {Record<string, any> | undefined} c */
const outputOf = (c) =>
  (typeof c?.content === "string"
    ? c.content
    : (c?.content ?? []).map((/** @type {any} */ x) => x?.text ?? "").join("\n")
  ).slice(0, 1200);

// `ended`: the run is over, so a call without a result never got one (no spinner for it).
/**
 * @param {unknown} text
 */
export function chatRows(text, ended = false) {
  /** @type {ChatRow[]} */
  const rows = [],
    /** @type {Map<string, Record<string, any>>} */
    results = new Map();
  const entries = [];
  for (const line of String(text).split("\n")) {
    if (!line.trim()) continue;
    try {
      entries.push(JSON.parse(line));
    } catch {
      /* a cut line */
    }
  }
  for (const e of entries)
    for (const c of Array.isArray(e?.message?.content) ? e.message.content : [])
      if (c?.type === "tool_result") results.set(c.tool_use_id, c);
  let n = 0;
  for (const e of entries) {
    if (e.type !== "user" && e.type !== "assistant") continue;
    const ts = Date.parse(e.timestamp ?? "") || 0;
    const content = e.message?.content;
    if (e.type === "user") {
      if (Array.isArray(content) && content.every((c) => c?.type === "tool_result")) continue;
      const t = textOf(content).trim();
      if (
        !t ||
        (rows.length &&
          (/^Base directory for this skill:/.test(t) || /^<[a-z-]+>/.test(t) || e.isMeta))
      )
        continue;
      rows.push({ type: "row", id: `log-${n++}`, k: "user", text: t, ts });
      continue;
    }
    for (const c of Array.isArray(content) ? content : []) {
      if (c?.type === "text" && c.text.trim())
        rows.push({ type: "row", id: `log-${n++}`, k: "assistant", text: c.text.trim(), ts });
      if (c?.type === "tool_use") {
        let row = rows.at(-1);
        if (row?.k !== "tools") {
          row = { type: "row", id: `log-${n++}`, k: "tools", chips: [], ts, text: null };
          rows.push(row);
        }
        let chip = row.chips.find((/** @type {any} */ x) => x.name === c.name);
        if (!chip) {
          chip = { name: c.name, symbol: SYMBOL(c.name), text: "", calls: [] };
          row.chips.push(chip);
        }
        const r = results.get(c.id);
        chip.calls.push({
          name: c.name,
          summary: summaryOf(c.input),
          output: r
            ? outputOf(r)
            : ended
              ? "No answer: the run ended before this call returned."
              : "",
          done: Boolean(r) || ended,
          error: Boolean(r?.is_error) || (!r && ended),
        });
        chip.text =
          VERB[c.name]?.(chip.calls.length) ??
          `Used ${toolName(c.name)}${chip.calls.length > 1 ? ` ×${chip.calls.length}` : ""}`;
      }
    }
  }
  for (const r of rows) for (const c of r.chips ?? []) delete c.name;
  return rows;
}
