// ticket/presenter/refresh: the words of the refresh at the foot of the left column: how old the data is,
// or what is wrong.
import { age } from "../../core/format.js";

/** @typedef {{ text: string | null, tooltip: string, reading: boolean }} Line
 *   text: null: the icon stands alone; reading: whether everything is being read */

/**
 * @param {{ updated: number | null, failure: import("../../core/errors.js").Failure | null,
 *   reading: boolean, keys: string | null, now: number }} o
 *   updated: when the last full read answered; keys: what is bound to the refresh
 * @returns {Line}
 */
export function refreshLine({ updated, failure, reading, keys, now }) {
  const old = updated === null ? null : `${age(now - updated)} ago`;
  const offline = failure?.kind === "offline";
  const since = old && !offline ? `updated ${old}` : null;
  const said = [failure?.message, since].filter(Boolean).join(", ") || "Refresh";
  return {
    text: reading ? null : offline ? "offline" : old,
    tooltip: `${reading ? "Refreshing…" : said}${keys ? ` (${keys})` : ""}`,
    reading,
  };
}
