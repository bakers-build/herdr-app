// shell/presenter/side: the sidebar's pure parts (plan map M4; Task 19 adds tabMarks).

// Two letters for the monogram: the first letters of the first two words, else the first two letters.
/** @param {string | null | undefined} name */
export function monogram(name) {
  const words = String(name || "?")
    .split(/[\s\-_/.]+/)
    .filter(Boolean);
  const s = words.length >= 2 ? words[0][0] + words[1][0] : (words[0] || "?").slice(0, 2);
  return s.toUpperCase();
}
