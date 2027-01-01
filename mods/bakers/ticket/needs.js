// ticket/needs: whether a ticket needs you, as its run's own agent says it: the ticket's run
// terminal (ticket/terminal) reports "blocked". Read from Herdr's live data when a view draws, so
// it appears and goes without a request.
import { agents } from "herdr";

import { runTerminal } from "./terminal.js";

/** The reason by the kind the agent reports; any other kind only waits. */
const WORDS = /** @type {Record<string, string>} */ ({
  permission: "Asks for permission",
  question: "Asked a question",
  auth: "Needs you to sign in",
});

/**
 * Why the ticket needs you and since when (null when Herdr does not tell), or null when it does
 * not. @param {string} id identifier @param {string} [uuid]
 * @returns {{ kind: string | null, text: string, since: number | null } | null}
 */
export function needsYou(id, uuid) {
  const waiting = runTerminal(id, uuid);
  if (waiting?.status !== "blocked") return null;
  return {
    kind: waiting.report?.kind ?? null,
    text: WORDS[waiting.report?.kind] ?? "Waits for you",
    since: agents().find((a) => a.address === waiting.address)?.since ?? null,
  };
}
