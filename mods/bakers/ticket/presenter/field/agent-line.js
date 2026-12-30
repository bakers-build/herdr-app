// ticket/presenter/field/agent-line: the agent line, shared by the card, the full view and the context.
// "Claude Code needs you" in the blocked tone, then where (from the run terminal's
// address) and since when. Needs you comes from the run's terminal (ticket/needs), which may
// wait before the server shows the run.
import { age, agentName, toMs } from "../../../core/format.js";
import { machineOf } from "../../../core/herdr.js";

/**
 * @param {{ run: any, runner?: string | null }} r
 * @param {any} terminal the run's terminal on this computer, if Herdr shows it
 * @param {number} now
 * @param {{ since: number | null } | null} [needs] the answer of needsYou
 * @returns {{ tone: string, ring: boolean, text: string, where: string | null, age: string | null, rest: string | null, line: string }}
 */
export function agentLine(r, terminal, now, needs = null) {
  let tone = "muted";
  let text = r.runner ? "No active run" : "No active run, no runner";
  if (needs) {
    tone = "blocked";
    text = `${r.run ? agentName(r.run.agent) : "The agent"} needs you`;
  } else if (r.run) {
    tone = "working";
    text = `${agentName(r.run.agent)} ${r.run.state === "running" ? "working" : r.run.state}`;
  }
  const where = machineOf(terminal);
  const start = needs ? needs.since : toMs(r.run?.started_at);
  const ago = start == null ? null : age(now - start);
  const rest = [where ? `on ${where}` : null, ago].filter(Boolean).join(", ") || null;
  const line = [`${text}${where ? ` on ${where}` : ""}`, ago].filter(Boolean).join(", ");
  return { tone, ring: !r.run && !needs, text, where, age: ago, rest, line };
}
