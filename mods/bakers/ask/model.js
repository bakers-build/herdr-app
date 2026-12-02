// ask/model: the pure parts, no Herdr import, so tests/ask/model.test.mjs runs them in plain Node.
// parseScreen, parseReport, wizardOn and declinedOn are herdr-agent-ask's (sachin-philip/herdr-agent-ask,
// mods/tabs-asks/parse.js and state.js), copied as they are; the bakers helpers at the end are ours.

/** @typedef {import("../ticket/model.js").BakeryRow} Row
 *  @typedef {import("../ticket/model.js").BakeryData} TicketData */

/** A choice the dialog offers: its number, text and the line under it.
 *  @typedef {{ n: number, label: string, detail: string }} Option */

/** What parseScreen reads from a pane's screen.
 *  @typedef {{ options: Option[], cursor: number | null, context: string, question: string }} Screen */

/** What parseReport reads from a status report.
 *  @typedef {{ kind: string, question: string, options: Option[], recommended: number | null, source: string }} Report */

/** One card of an agent that waits at a dialog (shared("bakers-ask.state").asks).
 *  @typedef {{
 *    id: string, address: string, pane: string | null, agent: string,
 *    program: { name: string, icon: string | null, tint: boolean } | null,
 *    ticket: string | null, run: string | number | null, turn: number, msg: string, detected_at: number,
 *    state: string, kind: string, question: string, options: Option[], recommended: number | null,
 *    context: string, source: string, enriched: boolean, answer: string | null, error: string | null,
 *    note: string | null, ended_at?: number, answered_at?: number, gone_since?: number,
 *    sent_turn?: number, sent_at?: number, wizard?: boolean, chosen?: Partial<Option> & { text?: string } | null,
 *  }} Ask */

/** A terminal's state as probe reads it.
 *  @typedef {import("../core/terminal.js").Probe} Probe */

/** A comment of a ticket, as comment_read returns it.
 *  @typedef {{ body: string }} Comment */

/** One question of a "# Question" comment, with its choices.
 *  @typedef {{ n: number, title: string, text: string,
 *    options: { key: string, label: string, detail: string, recommended: boolean }[] }} Question */

const OPTION = /^\s*([>❯]\s*)?(\d{1,2})\.\s+(.*?)\s*$/;
const RULE = /^[\s─╌═━]+$/;

// A prompt the person sent, not the input box at the bottom (which sits under a rule).
/** @param {string[]} lines
 *  @param {number} i */
function sentPrompt(lines, i) {
  if (!/^❯\s+\S/.test(lines[i])) return false;
  let j = i - 1;
  while (j >= 0 && !lines[j].trim()) j--;
  return !(j >= 0 && RULE.test(lines[j]));
}

// Numbered options on a screen, with the cursor's line and the line under each option.
/** @param {string | null | undefined} text */
export function parseScreen(text) {
  const lines = (text ?? "")
    .replace(/\r/g, "")
    .split("\n")
    .map((l) => l.replace(/^\s*│\s?/, "").replace(/\s*│\s*$/, ""));
  /** @type {Option[]} */
  let options = [],
    /** @type {number | null} */
    cursor = null,
    context = "",
    question = "";
  for (let i = 0; i < lines.length; i++) {
    const m = OPTION.exec(lines[i]);
    if (!m) continue;
    const n = Number(m[2]);
    if (options.length && n !== /** @type {Option} */ (options.at(-1)).n + 1) {
      options = [];
      cursor = null;
    }
    if (!options.length && n !== 1) continue;
    const detail =
      lines[i + 1] &&
      !OPTION.test(lines[i + 1]) &&
      !RULE.test(lines[i + 1]) &&
      /^\s{4,}\S/.test(lines[i + 1])
        ? lines[i + 1].trim()
        : "";
    options.push({ n, label: m[3], detail });
    if (m[1]) cursor = n;
  }
  if (options.length) {
    const first = lines.findIndex(
      (l) => OPTION.exec(l)?.[2] === "1" && l.includes(options[0].label),
    );
    for (let i = first - 1; i >= 0 && first - i < 12; i--) {
      const l = lines[i].trim();
      if (!l || RULE.test(l)) continue;
      if (/\?\s*$/.test(l) && !question) {
        question = l;
        continue;
      }
      if (question) break;
    }
  }
  let start = 0;
  for (let i = lines.length - 1; i >= 0; i--)
    if (sentPrompt(lines, i)) {
      start = i;
      break;
    }
  for (let i = lines.length - 1; i >= start; i--) {
    const l = lines[i];
    if (/^⏺\s+\S/.test(l) && !/^⏺\s+(User answered|Write\(|Read\(|Bash\(|Edit\()/.test(l)) {
      context = l.replace(/^⏺\s+/, "").trim();
      break;
    }
  }
  return { options, cursor, context, question };
}

// Claude Code says what it wants in its status report: no model needed.
/** @param {{ msg?: string, kind?: string } | null | undefined} report
 *  @returns {Report | null} */
export function parseReport(report) {
  const msg = report?.msg ?? "";
  if (report?.kind === "question") {
    const m = /^answer:\s*([\s\S]*?)\s*\(([^()]*(?:\([^()]*\)[^()]*)*)\)\s*$/.exec(msg);
    if (m) {
      const opts = m[2]
        .split(" · ")
        .map((s) => s.trim())
        .filter(Boolean);
      const rec = opts.findIndex((o) => /\(recommended\)/i.test(o));
      return {
        kind: "DECISION",
        question: m[1],
        options: opts.map((label, i) => ({ n: i + 1, label, detail: "" })),
        recommended: rec >= 0 ? rec : null,
        source: "report",
      };
    }
    return {
      kind: "QUESTION",
      question: msg.replace(/^answer:\s*/, ""),
      options: [],
      recommended: null,
      source: "report",
    };
  }
  if (report?.kind === "permission") {
    const m = /^approve\s+([^:]+):\s*([\s\S]*)$/.exec(msg);
    return {
      kind: "APPROVAL",
      question: m ? `Allow ${m[1]}: ${m[2]}` : msg.replace(/^approve\s*/, "Allow "),
      options: [],
      recommended: null,
      source: "report",
    };
  }
  if (report?.kind === "auth")
    return {
      kind: "STOPPED",
      question: `Logged out: run /login in the terminal.${msg ? ` (${msg})` : ""}`,
      options: [],
      recommended: null,
      source: "report",
    };
  if (report?.kind)
    return {
      kind: "UNCLEAR",
      question: msg || `${report.kind}`,
      options: [],
      recommended: null,
      source: "report",
    };
  return null;
}

// Claude Code's several-question dialog draws a tab bar; its report names only the first question,
// so no key is pressed while that bar is up.
const TABBAR = /^\s*←\s+(.*[☐☒].*?)\s+→\s*$/;
/** @param {string | null | undefined} text
 *  @returns {string[] | null} */
export function wizardOn(text) {
  const lines = (text ?? "").replace(/\r/g, "").split("\n").slice(-40);
  for (let i = lines.length - 1; i >= 0; i--) {
    const m = TABBAR.exec(lines[i]);
    if (m)
      return m[1]
        .split(/\s{2,}/)
        .map((s) => s.trim().replace(/^[☐☒]\s*/, ""))
        .filter((s) => s && !/^✔/.test(s));
  }
  return null;
}

// The person said no to the dialog in the terminal: not an answer, whatever the status says.
/** @param {string | null | undefined} text */
export function declinedOn(text) {
  const lines = (text ?? "").replace(/\r/g, "").split("\n");
  let start = Math.max(0, lines.length - 15);
  for (let i = lines.length - 1; i >= 0; i--)
    if (/^❯\s+\S/.test(lines[i]) && !/^❯\s*\d{1,2}\.\s/.test(lines[i])) {
      start = i;
      break;
    }
  return /User declined to answer|doesn't want to proceed|Request interrupted|Interrupted ·/.test(
    lines.slice(start).join("\n"),
  );
}

// --- bakers ---

// The attentions this panel shows, most urgent first; review is information only.
/** @type {(string | null)[]} */
export const ATTENTION = ["question", "plan_ready", "review"];
// Which comment type carries what each card shows.
/** @type {Record<string, string>} */
export const SOURCE = { question: "comment", plan_ready: "plan", review: "summary" };

// The tickets of the shared bakers state that wait on the person, most urgent first, then newest.
/** @param {TicketData | null | undefined} state */
export function waitingTickets(state) {
  const rows = Array.isArray(state?.rows) ? state.rows : [];
  const rank = (/** @type {Row} */ r) => ATTENTION.indexOf(r.attention);
  return rows
    .filter((r) => rank(r) >= 0)
    .sort((a, b) => rank(a) - rank(b) || (Number(b.changed) || 0) - (Number(a.changed) || 0));
}

// The agent's question: the newest `comment` headed "# Question" (bb-label-ticket-question), else
// the newest comment at all. `comments` come oldest first, as comment_read returns them.
/** @param {Comment[] | null | undefined} comments */
export function questionOf(comments) {
  const list = Array.isArray(comments) ? comments : [];
  return (
    [...list].reverse().find((c) => /^\s*#\s*Question\b/i.test(c?.body ?? "")) ??
    list.at(-1) ??
    null
  );
}

// The first `n` lines of a Markdown body with text in them, for a card.
/** @param {unknown} body
 *  @param {number} [n] */
export function excerpt(body, n = 6) {
  return String(body ?? "")
    .replace(/\r/g, "")
    .split("\n")
    .map((l) => l.trimEnd())
    .filter((l) => l.trim())
    .slice(0, n)
    .join("\n");
}

// A "# Question" comment (bb-label-ticket-question) as questions with their choices:
// "1. **Title.** text" then "   - a) label (**recommended** …)". The recommended choice is marked.
/** @param {unknown} body */
export function parseQuestion(body) {
  /** @type {Question[]} */
  const out = [];
  for (const raw of String(body ?? "")
    .replace(/\r/g, "")
    .split("\n")) {
    const line = raw.trimEnd();
    const q = line.match(/^\s*(\d+)\.\s+(.*)$/);
    if (q) {
      const m = q[2].match(/^\*\*(.+?)\*\*\s*(.*)$/);
      out.push({
        n: Number(q[1]),
        title: (m ? m[1] : q[2]).replace(/[.:]\s*$/, ""),
        text: m ? m[2] : "",
        options: [],
      });
      continue;
    }
    const o = line.match(/^\s*[-*]\s+([a-z])\)\s+(.*)$/i);
    if (o && out.length) {
      const text = o[2].trim();
      const recommended = /recommended/i.test(text);
      const label = text
        .replace(/\s*[—–-]?\s*\(?\*\*recommended\*\*.*$/i, "")
        .replace(/\s*\((?:recommended).*$/i, "")
        .replace(/[—–-]\s*$/, "")
        .trim();
      const detail =
        label && label !== text
          ? text
              .slice(label.length)
              .replace(/^[\s(—–-]+|\)$/g, "")
              .replace(/\*\*/g, "")
              .replace(/^recommended[:.]?\s*/i, "")
              .trim()
          : "";
      /** @type {Question} */ (out.at(-1)).options.push({
        key: o[1].toLowerCase(),
        label: label || text,
        detail,
        recommended,
      });
    } else if (
      out.length &&
      line.trim() &&
      !(/** @type {Question} */ (out.at(-1)).options.length) &&
      !/^Answer in a comment/i.test(line.trim())
    ) {
      /** @type {Question} */ (out.at(-1)).text =
        `${/** @type {Question} */ (out.at(-1)).text} ${line.trim()}`.trim();
    }
  }
  return out.filter((q) => q.title);
}

// The answer comment for the picked choices ({ [n]: key }) and an optional note.
/** @param {Question[]} questions
 *  @param {Record<number, string>} picked
 *  @param {string} [note] */
export function answerBody(questions, picked, note = "") {
  const lines = questions
    .map((q) => {
      const o = q.options.find((x) => x.key === picked[q.n]);
      return o ? `${q.n}. ${q.title}: ${o.key}) ${o.label}` : null;
    })
    .filter(Boolean);
  return [lines.join("\n"), String(note).trim()].filter(Boolean).join("\n\n");
}

// A long path in a label, shortened in the middle so its start and end stay readable:
// "/Users/me/.cache/bakers/agent-homes/claude/x/plugins/bb-workflow/references" ->
// "/Users/me/…/bb-workflow/references". Short paths and other text stay as they are.
/** @param {unknown} text */
export function midPath(text) {
  return String(text ?? "").replace(/\/[^\s"'`]{40,}/g, (p) => {
    const parts = p.split("/");
    return parts.length > 6 ? [...parts.slice(0, 3), "…", ...parts.slice(-2)].join("/") : p;
  });
}
