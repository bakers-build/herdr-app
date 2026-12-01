// bk/transcript: what an agent did in a run that has ended (its terminal is gone, so the chat has
// nothing to show): the Claude Code session log the run left in its agent home, read as a chat.
import { exec, readTextFile, home } from "herdr";

/** The newest session log of the ticket's worktree (its branch names the folder), or null. */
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

const textOf = (content) =>
  typeof content === "string"
    ? content
    : (content ?? [])
        .filter((c) => c?.type === "text")
        .map((c) => c.text)
        .join("\n");

/**
 * The log as chat rows, oldest first: { k: "prompt" | "user" | "agent" | "tools", text, tools }.
 * Tool calls in a row fold into one "tools" row with a count per tool.
 */
export function parseLog(text) {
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
        let row = last;
        if (last?.k !== "tools") {
          rows.push({ k: "tools", tools: {} });
          row = rows.at(-1);
        }
        row.tools[c.name] = (row.tools[c.name] ?? 0) + 1;
      }
    }
  }
  return rows;
}

const toolName = (n) => n.replace(/^mcp__[a-z0-9-]+__/i, "");
export const toolsLine = (tools) =>
  Object.entries(tools)
    .map(([n, c]) => (c > 1 ? `${toolName(n)} ×${c}` : toolName(n)))
    .join(" · ");

export async function readLog(path) {
  return parseLog(await readTextFile(path));
}

// The log as the chat's own rows (the helper's `feed` row format, docs/protocol.md): user, assistant
// and tools rows with chips (one per tool, its calls with summary, output and error). For a run
// whose terminal is gone, so Flockbook's chat can draw it as it draws a live one.
const SYMBOL = (name) =>
  /^Bash$/i.test(name)
    ? "terminal"
    : /^(Read|Edit|Write|MultiEdit|NotebookEdit)$/.test(name)
      ? "doc.text"
      : /^(Grep|Glob|WebSearch|ToolSearch)$/.test(name)
        ? "magnifyingglass"
        : "wrench";
const VERB = {
  Bash: (n) => (n > 1 ? `Ran ${n} commands` : "Ran a command"),
  Read: (n) => (n > 1 ? `Read ${n} files` : "Read a file"),
  Edit: (n) => (n > 1 ? `Edited ${n} files` : "Edited a file"),
  Write: (n) => (n > 1 ? `Wrote ${n} files` : "Wrote a file"),
};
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
const outputOf = (c) =>
  (typeof c?.content === "string"
    ? c.content
    : (c?.content ?? []).map((x) => x?.text ?? "").join("\n")
  ).slice(0, 1200);

// `ended`: the run is over, so a call without a result never got one (no spinner for it).
export function chatRows(text, ended = false) {
  const rows = [],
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
        let chip = row.chips.find((x) => x.name === c.name);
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

export async function readChatRows(path, ended = false) {
  return chatRows(await readTextFile(path), ended);
}
