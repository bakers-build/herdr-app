// The chat's "Since you left" card, its words: what came into this conversation while its chat was not on
// screen. Counted from the rows the chat already has and from the helper's `glance` line; nothing is asked of a
// model. The card is drawn by view/since.js.

/** @typedef {import("../glance.js").Glance} Glance */
/** @typedef {import("../glance.js").Seen} Seen */
/** @typedef {{ address: string, from: number, back: number }} Away */
/** @typedef {{ away: string, messages: number, words: number, facts: string, said: { id: string, at: string, text: string } | null }} Left */
/** @typedef {{ state?: string, needs?: string | null } | null} Summary */

// A shorter absence shows no card.
export const AWAY_MS = 5 * 60000;

// "47 minutes", "3 hours", "2 days".
/** @param {number} ms */
export function span(ms) {
  const m = Math.max(1, Math.round(ms / 60000));
  if (m < 60) return `${m} ${m === 1 ? "minute" : "minutes"}`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} ${h === 1 ? "hour" : "hours"}`;
  const d = Math.round(h / 24);
  return `${d} ${d === 1 ? "day" : "days"}`;
}

// Words in a text: runs of letters between spaces, and each CJK character as one.
/** @param {unknown} text */
export function words(text) {
  const s = String(text ?? "");
  const cjk = s.match(/[぀-ヿ㐀-鿿가-힯]/g)?.length ?? 0;
  const rest = s
    .replace(/[぀-ヿ㐀-鿿가-힯]/g, " ")
    .split(/\s+/)
    .filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
  return cjk + rest;
}

// "about 1,900": two digits kept, so it does not read as an exact count.
/** @param {number} n */
export function about(n) {
  if (n < 100) return String(Math.round(n / 10) * 10 || n);
  const p = 10 ** (String(Math.round(n)).length - 2);
  return (Math.round(n / p) * p).toLocaleString("en-US");
}

// "14:02" on this computer's clock.
/** @param {number} ms */
export function clock(ms) {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

// The owner came back to this chat. `seen`: the mark from before (glance.js seenFor), `g`: the agent's
// glance line now, `now`: ms. Null when the chat was on screen less than AWAY_MS ago, or nothing came.
/**
 * @param {string} address
 * @param {Seen | null | undefined} seen
 * @param {Glance | null | undefined} g
 * @param {number} now
 */
export function arrive(address, seen, g, now) {
  if (!seen?.at || !g?.id || seen.id === g.id || now - seen.at < AWAY_MS) return null;
  return { address, from: seen.at, back: now };
}

// What the card says. `rows`: the chat's rows; `away`: from `arrive`.
/**
 * @param {import("../model.js").ChatRow[] | null | undefined} rows
 * @param {Away} away
 * @param {Glance | null | undefined} g
 * @returns {Left}
 */
export function sinceLeft(rows, away, g) {
  const came = (rows ?? []).filter(
    (r) => r.k === "assistant" && r.ts > away.from && r.ts <= away.back,
  );
  const own = (rows ?? []).filter((r) => r.k === "user" && r.from == null);
  const said = own[own.length - 1] ?? null;
  const first = said
    ? (String(said.text ?? "")
        .split("\n")
        .map((l) => l.trim())
        .find(Boolean) ?? "")
    : "";
  return {
    away: span(away.back - away.from),
    messages: came.length,
    words: came.reduce((n, r) => n + words(r.text), 0),
    facts: facts(g),
    said: said && first ? { id: said.id, at: said.ts ? clock(said.ts) : "", text: first } : null,
  };
}

// The line of counts: "You were away 47 minutes · 6 new messages · about 1,900 words".
/** @param {Left} s */
export function countLine(s) {
  const out = [`You were away ${s.away}`];
  if (s.messages)
    out.push(
      `${s.messages} new ${s.messages === 1 ? "message" : "messages"}`,
      `about ${about(s.words)} words`,
    );
  else out.push("no new message in the rows loaded");
  return out.join(" · ");
}

/**
 * @param {number} n
 * @param {string} one
 * @param {string} many
 */
const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
// The line from the log: "Edited 5 files · pytest passed after the last edit". "" when there is nothing.
/** @param {Glance | null | undefined} g */
export function facts(g) {
  if (!g) return "";
  const out = [];
  if (g.edited) out.push(`edited ${count(g.edited, "file", "files")}`);
  const after = g.edited ? " after the last edit" : "";
  const test = g.test || "a test command";
  if (g.tests === "passed") out.push(`${test} passed${after}`);
  else if (g.tests === "failed") out.push(`${test} failed${after}`);
  else if (g.tests === "ran") out.push(`${test} ran${after}, result not known`);
  else if (g.tests === "none") out.push("no test run after the last edit");
  if (g.failed && g.tests !== "failed") out.push(`the last command failed: ${g.failed}`);
  if (!out.length && g.commands) out.push(`ran ${count(g.commands, "command", "commands")}`);
  const s = out.join(" · ");
  return s ? s[0].toUpperCase() + s.slice(1) : "";
}
