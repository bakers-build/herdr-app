// ticket/presenter/context: a ticket as the views of the open ticket show it, in the places of the web
// ticket page (ticket/placement.js): its text (description, and the newest acceptance, plan and summary
// comment), the comments and the runs. Its properties: presenter/properties.js.
import { age, agentName, dateTime, duration, toMs } from "../../core/format.js";
import { activeRun, FAILED, isActiveRun, mayHaveLog, newestFirst } from "../../run/model.js";
import { comments } from "./full.js";

/** The web's link kinds (bb_core LinkKind::KINDS). */
const LINK_KINDS = ["mr", "ci", "branch", "doc", "report", "design", "ddev", "chat", "entry"];
/** The kinds the Testing tab lists (TicketLinkGroups::testLinks). */
const TEST_KINDS = ["report", "ddev", "entry"];

/**
 * A link's kind, a port of the web's LinkKind::fromUri; a stored kind wins unless it is doc or
 * unknown. @param {string} uri @param {unknown} [stored]
 */
export function linkKind(uri, stored) {
  if (stored !== "doc" && LINK_KINDS.includes(/** @type {string} */ (stored)))
    return /** @type {string} */ (stored);
  const has = (/** @type {string[]} */ ...parts) => parts.some((p) => uri.includes(p));
  // First: its query (path=/checks) must not match a later arm.
  if (/\/ticket\/[^/?]+\/link\/[a-z]/.test(uri)) return "entry";
  if (has("/-/merge_requests/", "/pull/")) return "mr";
  // Report before CI: a report artifact URL also contains /-/jobs/.
  if (has("/artifacts/", "playwright-report")) return "report";
  if (has("designbook")) return "design";
  if (has("/-/pipelines/", "/-/jobs/", "/actions/runs/", "/checks")) return "ci";
  if (has("/-/tree/", "/-/commits/", "/-/branches", "/tree/", "/commit/")) return "branch";
  if (has(".slack.com/archives/")) return "chat";
  if (has(".ddev.site")) return "ddev";
  return "doc";
}

/** A link's host, or "" for no URL. @param {string} href */
function hostOf(href) {
  try {
    return new URL(href).host;
  } catch {
    return "";
  }
}

/** The steps of an instruction that is a numbered list and nothing else, else null.
 *  @param {string | null} text */
function stepsOf(text) {
  const lines = (text ?? "").split("\n").filter((l) => l.trim());
  const steps = lines.map((l) => /^\d+[.)]\s+(.+)$/.exec(l.trimEnd())?.[1]);
  return lines.length && steps.every((s) => s) ? /** @type {string[]} */ (steps) : null;
}

/**
 * The Testing tab, there while the ticket carries ready-to-test: the newest testing_instruction
 * and the test links (report, ddev, entry), each named by its title, host or URL.
 * @param {any} detail
 */
export function testing(detail) {
  const tk = detail.ticket;
  const instruction =
    [...(detail.comments ?? [])].reverse().find((c) => c.type === "testing_instruction")?.body ??
    null;
  return {
    instruction,
    steps: stepsOf(instruction),
    empty: instruction ? null : "Nothing to test yet.",
    links: (tk.links ?? []).flatMap((/** @type {any} */ l) => {
      const href = String(l.uri ?? l.url ?? "");
      if (!TEST_KINDS.includes(linkKind(href, l.options?.bakers?.kind))) return [];
      return [{ title: l.title || hostOf(href) || href, href }];
    }),
  };
}

/** The label a ticket is tested with. */
export const READY_TO_TEST = "ready-to-test";

/**
 * Every run, the newest first: its line and what a click unfolds.
 * @param {any[] | undefined} runs @param {number} now @param {string | null} reason why a run that
 *   goes on has no terminal here
 */
function runList(runs, now, reason) {
  const all = newestFirst(runs).map((r) => {
    const [start, end] = [toMs(r.started_at), toMs(r.ended_at)];
    const active = isActiveRun(r);
    /** @type {[string, string][]} */
    const facts = [
      ["Result", r.state ?? ""],
      ["Agent", agentName(r.agent)],
      ["Started", dateTime(start)],
      ["Ended", active ? "Still running" : dateTime(end)],
      ["Duration", start === null ? "" : duration((active ? now : (end ?? Number.NaN)) - start)],
    ];
    return {
      key: r.uuid,
      meta: [
        r.number ? `Run ${r.number}` : "Run",
        r.step ?? null,
        start === null ? "" : age(now - start),
      ],
      state: r.state,
      facts: facts.filter(([, value]) => value),
      // its error log: to be read, none (also said of a failed run), or nothing to say
      log: mayHaveLog(r) ? "read" : r.state === FAILED ? "none" : null,
    };
  });
  return {
    all,
    empty: all.length ? null : "No runs yet",
    reason: activeRun(runs ?? []) ? reason : null,
  };
}

/** The newest comment of each type the middle shows, as drawn; null without one.
 *  @param {any[]} list as comments() gives them, oldest first */
function textOf(list) {
  const newest = (/** @type {string} */ type) => list.filter((c) => c.type === type).at(-1) ?? null;
  return { acceptance: newest("acceptance"), plan: newest("plan"), summary: newest("summary") };
}

/**
 * @param {any} detail
 * @param {{ reason: string | null, now: number }} o reason: why a run that goes on has no terminal here
 */
export function context(detail, o) {
  const list = comments(detail, o.now);
  return {
    id: detail.ticket.identifier,
    testing: testing(detail),
    text: { description: (detail.ticket.description ?? "").trim(), ...textOf(list) },
    comments: list,
    runs: runList(detail.runs, o.now, o.reason),
  };
}
