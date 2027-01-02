// ticket/estimate: an estimate as people write it, and back.

/** What a text that is no time gets. */
export const ESTIMATE_HELP = "Write the estimate like 8h, 45m or 6h 30m.";

/** Seconds of "4" (hours), "4:30" (hours and minutes), "8h", "45m", "6h 30m"; 0 for an empty
 *  text; null when unreadable. @param {string} text */
export function parseEstimate(text) {
  const t = String(text ?? "").trim();
  if (!t) return 0;
  if (/^\d+$/.test(t)) return Number(t) * 3600;
  const hm = t.match(/^(\d+):([0-5]\d)$/);
  if (hm) return Number(hm[1]) * 3600 + Number(hm[2]) * 60;
  const m = t.match(/^(?:(\d+)\s*h)?\s*(?:(\d+)\s*m)?$/i);
  if (!m || (m[1] === undefined && m[2] === undefined)) return null;
  return Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60;
}

/** Seconds as hours and minutes: 8h, 30m, 1h 30m; empty for none and for less than half a minute.
 *  @param {unknown} s */
export function estimateText(s) {
  const m = typeof s === "number" && s > 0 ? Math.round(s / 60) : 0;
  const h = Math.floor(m / 60);
  return [h ? `${h}h` : "", m % 60 ? `${m % 60}m` : ""].filter(Boolean).join(" ");
}
