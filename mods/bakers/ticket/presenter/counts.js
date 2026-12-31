// ticket/presenter/counts: the words of the status item.
import { age } from "../../core/format.js";

/**
 * @param {{ count: number, updated: number | null, failure: any, now: number }} o
 * @returns {{ text: string, tone?: string, strong?: boolean }[]}
 */
export function statusParts(o) {
  if (o.failure?.kind === "offline") return [{ text: "bakers offline" }];
  if (o.failure && !o.updated) return [{ text: o.failure.message }];
  if (!o.updated) return [{ text: "bakers" }];
  /** @type {{ text: string, tone?: string, strong?: boolean }[]} */
  const parts = [
    { text: `My runs ${o.count}`, ...(o.count ? { tone: "blocked", strong: true } : {}) },
  ];
  parts.push({ text: `updated ${age(o.now - o.updated)} ago` });
  return parts;
}
