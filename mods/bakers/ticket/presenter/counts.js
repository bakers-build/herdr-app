// ticket/presenter/counts: the needs-you count for the rail and the status item.
import { age } from "../../core/format.js";

/** @param {number} count */
export const railLabel = (count) => ({
  text: count ? `b ${count}` : "b",
  aria: `bakers, ${count} ${count === 1 ? "ticket needs" : "tickets need"} you`,
  tone: count ? "blocked" : "accent",
});

/**
 * The status item's name for the project choice: every project, the one chosen, or how many.
 * @param {string[]} chosen @param {{ uuid: string, name: string }[]} choices
 */
export function scopeLabel(chosen, choices) {
  if (!chosen.length) return "All projects";
  if (chosen.length === 1) return choices.find((p) => p.uuid === chosen[0])?.name ?? "1 project";
  return `${chosen.length} projects`;
}

/**
 * @param {{ scope: string, count: number, updated: number | null, failure: any, now: number }} o
 * @returns {{ text: string, tone?: string, strong?: boolean }[]}
 */
export function statusParts(o) {
  if (o.failure?.kind === "offline") return [{ text: "bakers offline" }];
  if (o.failure && !o.updated) return [{ text: o.failure.message }];
  /** @type {{ text: string, tone?: string, strong?: boolean }[]} */
  const parts = [{ text: o.scope }];
  if (o.count > 0) parts.push({ text: `${o.count} need you`, tone: "blocked", strong: true });
  if (o.updated) parts.push({ text: `updated ${age(o.now - o.updated)} ago` });
  return parts;
}
