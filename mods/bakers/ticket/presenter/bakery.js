// ticket/presenter/bakery: the Bakery's row rules: how much a row needs you, its light, and its words.
// Functions of a row (ticket/model.js BakeryRow); cliOf also reads the herdr CLI's agents.
import { cliAgents } from "../../core/terminal.js";

// An agent that ended its turn while its run is still open waits for the developer: it asked in plain
// text, not with a question tool (no "blocked" status then).
/** @param {import("../model.js").BakeryRow} r */
export const turnWaits = (r) => {
  const st = r.terminal?.status ?? r.cli?.status;
  return Boolean(r.run) && (st === "idle" || st === "done");
};

// needs you (question, then plan, then review; a blocked agent counts as a question), running, the rest.
/** @param {import("../model.js").BakeryRow} r */
export function rank(r) {
  if (r.terminal?.status === "blocked" || r.cli?.status === "blocked" || r.attention === "question")
    return 0;
  if (r.attention === "plan_ready") return 1;
  if (r.attention === "review") return 2;
  if (turnWaits(r)) return 3;
  if (r.run || r.terminal || r.cli) return 4;
  return 5;
}

/** The light of a row: "blocked" (needs you now), "waiting" (plan or review), "working", "idle".
 *  @param {import("../model.js").BakeryRow} r */
export function light(r) {
  if (r.terminal?.status === "blocked" || r.cli?.status === "blocked" || r.attention === "question")
    return "blocked";
  if (r.attention) return "waiting";
  // The agent's own status (app terminal, else herdr CLI) knows best; without one, the server's run.
  const st = r.terminal?.status ?? r.cli?.status;
  if (st) return st === "working" ? "working" : "idle";
  return r.run?.state === "running" ? "running" : "idle";
}

/** @param {number | null} ms */
const ago = (ms) => {
  if (!ms) return "";
  const m = Math.floor((Date.now() - ms) / 60000);
  return m < 1
    ? "now"
    : m < 60
      ? `${m}m`
      : m < 1440
        ? `${Math.floor(m / 60)}h`
        : `${Math.floor(m / 1440)}d`;
};
/** @type {Record<string, string>} */
const STATUS_WORD = { working: "working", blocked: "waits for you", idle: "idle", done: "done" };
/** One line on the run: the ticket's state, where the agent runs and what it does, how long the run is on.
 *  @param {import("../model.js").BakeryRow} r */
export function runLine(r) {
  const parts = [r.state];
  if (r.terminal)
    parts.push(
      STATUS_WORD[/** @type {string} */ (r.terminal.status)] ?? r.terminal.status ?? "live",
    );
  else if (r.cli) parts.push(`herdr CLI · ${STATUS_WORD[r.cli.status] ?? r.cli.status}`);
  else if (r.run) parts.push(r.run.state === "running" ? "running, no terminal here" : r.run.state);
  if (r.run?.started) parts.push(ago(r.run.started));
  return parts.filter(Boolean).join(" · ");
}

/** @type {Record<string, string>} */
export const ATTENTION_TEXT = {
  question: "Asked a question",
  plan_ready: "Plan ready",
  review: "Ready for review",
};

/** What the row waits for, in words, or null. @param {import("../model.js").BakeryRow} r */
export function why(r) {
  if (r.terminal?.status === "blocked") return "Agent waits for you";
  if (r.cli?.status === "blocked") return "Agent waits for you (herdr CLI)";
  return r.attention ? ATTENTION_TEXT[r.attention] : null;
}

/** The herdr CLI agent of a row's run: the one working in a folder named like the row's branch.
 *  @param {import("../model.js").BakeryRow} r
 *  @returns {import("../model.js").CliAgent | null} */
export function cliOf(r) {
  if (!r.branch) return null;
  return cliAgents().find((a) => a.cwd.endsWith(`/${r.branch}`)) ?? null;
}
