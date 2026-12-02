// shell/presenter/side: the sidebar's pure parts (plan map M4).

// Status marks for a space's tabs: all of them up to 5, else the first 3 and "+N".
/** @param {import("herdr").TabInfo[]} tabs */
export function tabMarks(tabs) {
  const live = tabs.filter((t) => t.status);
  if (live.length <= 5) return { shown: live, more: 0 };
  return { shown: live.slice(0, 3), more: live.length - 3 };
}

// Two letters for the monogram: the first letters of the first two words, else the first two letters.
/** @param {string | null | undefined} name */
export function monogram(name) {
  const words = String(name || "?")
    .split(/[\s\-_/.]+/)
    .filter(Boolean);
  const s = words.length >= 2 ? words[0][0] + words[1][0] : (words[0] || "?").slice(0, 2);
  return s.toUpperCase();
}
