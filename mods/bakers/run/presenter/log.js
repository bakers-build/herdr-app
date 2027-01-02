// run/presenter/log: what the part "Error log" of a run says: the end of the text, or why there is none.

/** @type {Record<import("../store.js").Phase, string>} */
const WORDS = {
  reading: "Reading the error log...",
  text: "",
  none: "No error log",
  denied: "You may see this run but not its logs.",
  "no-sign-in": "The error log cannot be read with this bakers CLI. Update it first.",
  failed: "The error log could not be read.",
};

/** @typedef {{ note: string | null, lines: string[] | null, failure: string | null }} LogPart */

/** @param {"read" | "none"} there none: the server has none, so nobody asks
 *  @param {import("../store.js").Log | null} log what is known of it @returns {LogPart} */
export function logPart(there, log) {
  const phase = there === "none" ? there : (log?.phase ?? "reading");
  if (phase === "failed") return { note: null, lines: null, failure: WORDS.failed };
  if (!log || phase !== "text") return { note: WORDS[phase], lines: null, failure: null };
  const { lines, cut } = log.end;
  const note = cut && `The end of the log: ${cut}. Copy takes all of it.`;
  return { note, lines, failure: null };
}
