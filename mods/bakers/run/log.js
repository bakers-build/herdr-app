// run/log: the text of an error log as it is kept, and the end of it that is drawn. Pure.

/** What is drawn of a long log: so many lines at most, and so many characters. */
const LINES = 200;
const CHARACTERS = 16_000;

/** What a terminal acts on instead of showing it: a title or a link up to its end, colors and moves, and
 *  other escapes. One that never ends stops with its line. */
const ESCAPES = new RegExp(
  [
    "(?:\\u001b\\]|\\u009d)[^\\u0007\\u001b\\n]*(?:\\u0007|\\u001b\\\\)?",
    "\\u001b[PX^_][^\\u001b\\n]*(?:\\u001b\\\\)?",
    "(?:\\u001b\\[|\\u009b)[0-?]*[ -/]*[@-~]?",
    "\\u001b[ -/]*[0-~]?",
  ].join("|"),
  "g",
);
/** Every other control character but tab and line break. */
const CONTROLS = new RegExp("[\\u0000-\\u0008\\u000b-\\u001f\\u007f-\\u009f]", "g");

/** The text without terminal codes, each line ended by a line break alone. @param {string} raw */
export const cleaned = (raw) =>
  raw
    .replace(/\r+\n?/g, "\n")
    .replace(ESCAPES, "")
    .replace(CONTROLS, "");

/** @typedef {{ lines: string[], cut: string | null }} End cut: how much of all it is; null for all of it */

/** 5310 as 5,310: Herdr's engine has no number formats. @param {number} n */
const grouped = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, ",");

/** The end of a text, where the cause mostly is. @param {string} text @returns {End} */
export function endOf(text) {
  const all = text.replace(/\n$/, "");
  const lines = all.split("\n");
  const end = lines.slice(-LINES).join("\n");
  if (end.length > CHARACTERS)
    return {
      // not the second half of a character that takes two
      lines: end
        .slice(-CHARACTERS)
        .replace(/^[\udc00-\udfff]/, "")
        .split("\n"),
      cut: `${grouped(CHARACTERS)} of ${grouped(all.length)} characters`,
    };
  return {
    lines: lines.slice(-LINES),
    cut: lines.length > LINES ? `${LINES} of ${grouped(lines.length)} lines` : null,
  };
}
