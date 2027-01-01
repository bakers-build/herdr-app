// core/format: small formatting helpers shared by the bakers views.

/** "35m", "2h", "3d" for a duration in ms; "" when unknown. @param {number | null} ms */
export function age(ms) {
  if (ms == null || Number.isNaN(ms)) return "";
  const min = Math.max(1, Math.round(ms / 60000));
  if (min < 60) return `${min}m`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h}h`;
  return `${Math.floor(h / 24)}d`;
}

/** A duration in hours and minutes, "1h 5m"; "" when unknown. @param {number | null} ms */
export function duration(ms) {
  if (ms == null || Number.isNaN(ms) || ms < 0) return "";
  const min = Math.round(ms / 60000);
  if (min < 1) return "under a minute";
  const h = Math.floor(min / 60);
  return [h ? `${h}h` : "", min % 60 ? `${min % 60}m` : ""].filter(Boolean).join(" ");
}

/** A moment as local date and time, "2026-07-01 10:05"; "" when unknown. @param {number | null} ms */
export function dateTime(ms) {
  if (ms == null) return "";
  const d = new Date(ms);
  const two = (/** @type {number} */ n) => String(n).padStart(2, "0");
  const day = [d.getFullYear(), two(d.getMonth() + 1), two(d.getDate())].join("-");
  return `${day} ${two(d.getHours())}:${two(d.getMinutes())}`;
}

/** Epoch seconds, epoch ms or an ISO string, as ms; null when absent. @param {unknown} v */
export function toMs(v) {
  if (v == null || v === "") return null;
  if (typeof v === "number") return v < 1e12 ? v * 1000 : v;
  const n = Date.parse(String(v));
  return Number.isNaN(n) ? null : n;
}

/** The same as whole Unix seconds, in which the server compares times; null when absent. @param {unknown} v */
export function seconds(v) {
  const ms = toMs(v);
  return ms === null ? null : Math.floor(ms / 1000);
}

/** The first line of a Markdown text that is no heading, else the first heading; without the marks of a
 *  heading or a list. @param {string} text */
export function firstLine(text) {
  const lines = String(text ?? "")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  const line = lines.find((l) => !/^#+\s/.test(l)) ?? lines[0] ?? "";
  return line.replace(/^(#+|[-*+]|\d+[.)])\s+/, "");
}

/** The UTF-8 bytes of a text, counted by code point (no TextEncoder in Herdr's runtime). @param {string} s */
export function utf8Bytes(s) {
  let n = 0;
  for (const ch of String(s ?? "")) {
    const c = /** @type {number} */ (ch.codePointAt(0));
    n += c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4;
  }
  return n;
}

/** What a person reads for an agent name from a run. @param {string} agent */
export function agentName(agent) {
  /** @type {Record<string, string>} */
  const names = { claude: "Claude Code", codex: "Codex", gemini: "Gemini", pi: "Pi" };
  if (!agent) return "Agent";
  return names[agent] ?? agent.charAt(0).toUpperCase() + agent.slice(1);
}
