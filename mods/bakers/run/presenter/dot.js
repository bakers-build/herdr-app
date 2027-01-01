// run/presenter/dot: a run's status as a dot: its name and what it says under the pointer.
import { age } from "../../core/format.js";

/** What a blocked agent asks for, by the kind it reports; any other kind only waits. */
const ASKS = /** @type {Record<string, string>} */ ({
  permission: "Asks for permission",
  question: "Asked a question",
  auth: "Needs you to sign in",
});

/** What a status says besides its name. @param {import("../state.js").Status} status @param {number} now
 *  @param {string | null | undefined} why @returns {(string | null | undefined)[]} */
function detailsOf({ name, kind, since, seen }, now, why) {
  const ago = since === null ? null : age(now - since);
  switch (name) {
    case "blocked":
      return [ASKS[kind ?? ""] ?? "Waits for you", ago];
    case "waiting":
      return [`idle for ${ago}`];
    case "unknown":
      return [seen ? "Its terminal reports no status" : why];
    default:
      return [];
  }
}

/** @param {import("../state.js").Status | null} status @param {number} now
 *  @param {string | null} [why] why there is no terminal here
 *  @returns {import("../../core/side.js").RowDot | null} */
export function dotOf(status, now, why) {
  if (!status) return null;
  const name = status.name.charAt(0).toUpperCase() + status.name.slice(1);
  return {
    state: status.name,
    title: [name, ...detailsOf(status, now, why)].filter(Boolean).join(" · "),
  };
}
