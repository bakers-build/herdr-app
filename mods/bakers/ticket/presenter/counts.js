// ticket/presenter/counts: the words of the status item.
import { age } from "../../core/format.js";

/**
 * @param {{ updated: number | null, failure: any, now: number }} o
 * @returns {string}
 */
export function statusText({ updated, failure, now }) {
  if (failure?.kind === "offline") return "bakers offline";
  if (updated) return `updated ${age(now - updated)} ago`;
  return failure?.message ?? "bakers";
}
