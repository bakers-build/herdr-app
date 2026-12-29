// ticket/needs: whether a ticket needs you, as its run's own agent says it: a live run terminal
// labelled with the ticket reports "blocked". Read from Herdr's live data when a view draws, so
// it appears and goes without a request.
import { agents, terminals } from "herdr";

/** The reason by the kind the agent reports; any other kind only waits. */
const WORDS = /** @type {Record<string, string>} */ ({
  permission: "Asks for permission",
  question: "Asked a question",
  auth: "Needs you to sign in",
});

/**
 * Why the ticket needs you and since when (null when Herdr does not tell), or null when it does
 * not. @param {string} id identifier @param {string} [uuid]
 * @returns {{ text: string, since: number | null } | null}
 */
export function needsYou(id, uuid) {
  const waiting = terminals().find((t) => {
    const v = t?.labels?.["bakers.ticket"];
    return (
      t.state === "live" &&
      t.status === "blocked" &&
      v != null &&
      (v === id || Boolean(uuid && v === uuid))
    );
  });
  if (!waiting) return null;
  return {
    text: WORDS[waiting.report?.kind] ?? "Waits for you",
    since: agents().find((a) => a.address === waiting.address)?.since ?? null,
  };
}
