// ticket/presenter/context: a ticket as the right panel shows it (R2-3), in the places of the web
// ticket page (ticket/placement.js): the canvas zones (the Markdown sections Description, the one
// editable, and the read-only comments Acceptance criteria and Summary, the run trail, the documents, Activity) and the inspector
// groups (Reviews, Properties, Code, Links, Status, Agent and conductor). The panel draws them
// beside the document (view/document.js).
import { age, agentName, toMs } from "../../core/format.js";
import { sectionText } from "../form/section.js";
import { activeRun, isClosed } from "../rules.js";
import { agentLine } from "./field/agent-line.js";
import { comments } from "./full.js";

/** The web's document tabs: comment type and label, in the web's order. */
export const DOCUMENT_KINDS = [
  ["spec", "Spec"],
  ["plan", "Plan"],
  ["test", "Test plan"],
  ["review", "Review"],
];

/** @type {[import("../form/section.js").Section, string][]} */
const SECTIONS = [
  ["description", "Description"],
  ["acceptance", "Acceptance criteria"],
  ["summary", "Summary"],
];

const CLIP_LINES = 8;
const CLIP_CHARS = 600;
/** The sections shortened behind More. */
const CLIPPED = ["description", "acceptance"];

/**
 * A long Markdown text's start for the folded view: its first 8 lines, at most 600 characters
 * (cut at a word, with "…"), a code fence cut open closed again; null when the text is short.
 * @param {string} text
 */
export function clip(text) {
  const lines = String(text ?? "").split("\n");
  /** @type {string[]} */
  const kept = [];
  let chars = 0;
  for (const line of lines) {
    if (kept.length === CLIP_LINES) break;
    if (chars + line.length > CLIP_CHARS) {
      const room = line.slice(0, Math.max(0, CLIP_CHARS - chars));
      const cut = room.slice(0, Math.max(room.lastIndexOf(" "), 0)).trimEnd();
      kept.push(`${cut || room}…`);
      break;
    }
    kept.push(line);
    chars += line.length + 1;
  }
  if (kept.length === lines.length && kept.at(-1) === lines.at(-1)) return null;
  if (kept.filter((l) => l.trimStart().startsWith("```")).length % 2) kept.push("```");
  return kept.join("\n");
}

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

/**
 * The Testing tab: offered while the ticket carries ready-to-test; the newest testing_instruction
 * and the test links (report, ddev, entry), each named by its title, host or URL.
 * @param {any} detail
 */
export function testing(detail) {
  const tk = detail.ticket;
  const instruction =
    [...(detail.comments ?? [])].reverse().find((c) => c.type === "testing_instruction")?.body ??
    null;
  return {
    available: (tk.labels ?? []).includes("ready-to-test"),
    instruction,
    empty: instruction ? null : "Nothing to test yet.",
    links: (tk.links ?? []).flatMap((/** @type {any} */ l) => {
      const href = String(l.uri ?? l.url ?? "");
      if (!TEST_KINDS.includes(linkKind(href, l.options?.bakers?.kind))) return [];
      return [{ title: l.title || hostOf(href) || href, href }];
    }),
  };
}

/** What happened, in words: bb_activity's kind with its states. @param {any} a */
export function activityText(a) {
  if (a.kind === "created") return a.actor ? `Created by ${a.actor}` : "Created";
  if (a.kind === "status_changed") return `${a.previous ?? "new"} to ${a.next ?? "?"}`;
  if (a.kind === "claimed") return a.step ? `Run started, ${a.step}` : "Run started";
  if (a.kind === "run_ended") return a.step ? `Run ended, ${a.step}` : "Run ended";
  if (a.kind === "assigned") return "Assigned";
  if (a.kind === "review_requested") return "Review requested";
  if (a.kind === "review_completed") return "Review completed";
  return String(a.kind ?? "");
}

/** bb_ticket priority: 1 High, 2 Medium, 3 Low; another number as itself. @param {unknown} p */
export function priorityText(p) {
  if (p == null) return "-";
  return { 1: "High", 2: "Medium", 3: "Low" }[/** @type {1|2|3} */ (p)] ?? String(p);
}

/** An estimate in seconds as hours and minutes: 8h, 30m, 1h 30m. @param {unknown} s */
export function estimateText(s) {
  if (typeof s !== "number" || s <= 0) return "-";
  const m = Math.round(s / 60);
  const h = Math.floor(m / 60);
  return [h ? `${h}h` : "", m % 60 ? `${m % 60}m` : ""].filter(Boolean).join(" ") || "-";
}

/**
 * The web's run trail: the two newest runs by start, oldest first, after "+N earlier"; all of
 * them for the expanded list. @param {any[] | undefined} runs @param {number} now
 */
export function runTrail(runs, now) {
  const all = [...(runs ?? [])]
    .sort((a, b) => (toMs(a.started_at) ?? 0) - (toMs(b.started_at) ?? 0))
    .map((r) => ({
      state: r.state,
      agent: agentName(r.agent),
      age: age(now - (toMs(r.started_at) ?? now)),
    }));
  const steps = all.slice(-2);
  return {
    earlier: all.length - steps.length,
    steps,
    empty: all.length ? null : "No runs yet",
    all,
  };
}

/**
 * The document tabs: per present kind, in the web's order, its newest comment.
 * @param {any} detail @param {number} now
 */
export function documents(detail, now) {
  const entries = comments({ comments: detail.comments }, now);
  const list = detail.comments ?? [];
  // comments come oldest first: the last of a kind is its newest
  /** @type {Record<string, number>} */
  const newest = {};
  list.forEach((/** @type {any} */ c, /** @type {number} */ i) => {
    newest[c.type] = i;
  });
  return DOCUMENT_KINDS.flatMap(([type, label]) =>
    newest[type] === undefined ? [] : [{ type, label, comment: entries[newest[type]] }],
  );
}

/** @param {any} tk the ticket @param {boolean} locked */
function properties(tk, locked) {
  const or = (/** @type {unknown} */ v) => (v == null || v === "" ? "-" : String(v));
  const origin = tk.origin ?? null;
  return [
    { field: "assignee_user_id", label: "Assignee", value: or(tk.assignee) },
    {
      field: "reviewers",
      label: "Reviewers",
      value: (tk.reviewers ?? []).length ? tk.reviewers.join(", ") : "-",
    },
    { field: "conductor_id", label: "Conductor", value: or(tk.conductorInfo?.label) },
    { field: "priority", label: "Priority", value: priorityText(tk.priority) },
    { field: "time_estimate", label: "Estimate", value: estimateText(tk.time_estimate) },
    { field: "labels", label: "Labels", value: tk.labels ?? [], locked },
    { field: "recipe", label: "Recipe", value: or(tk.recipe) },
    { field: "ticket_type", label: "Type", value: or(tk.type) },
    { field: "parent_id", label: "Parent", value: or(tk.parent) },
    {
      field: "origin",
      label: "Origin",
      value: or(origin),
      url: /^https?:\/\//.test(origin ?? "") ? origin : null,
    },
  ];
}

/**
 * @param {any} detail
 * @param {{ terminal: any, reason: string | null, now: number, activity: any[] | null, activityServed: boolean }} o
 */
export function context(detail, o) {
  const tk = detail.ticket;
  const run = activeRun(detail.runs);
  const agent = agentLine(
    { run, why: detail.why, since: detail.since, conductor: tk.conductor },
    o.terminal,
    o.now,
  );
  const frozenSince = toMs(tk.frozen_at);
  return {
    id: tk.identifier,
    sub: tk.frozen ? `${tk.state}, frozen` : tk.state,
    agent: {
      ...agent,
      show: o.reason,
      cancel: run ? null : "No run is active",
      hint: "R moves, G shows the agent.",
    },
    // the server refuses label changes on a closed ticket
    properties: properties(tk, isClosed(tk)),
    code: [
      { field: "branch_name", label: "Branch", value: tk.branch_name ?? "-" },
      { field: "base_branch", label: "Base", value: tk.base_branch ?? "-" },
    ],
    links: (tk.links ?? []).map((/** @type {any} */ l) => ({
      title: l.title ?? l.uri,
      uri: l.uri,
    })),
    status: tk.frozen
      ? {
          text: `Yes${frozenSince ? `, ${age(o.now - frozenSince)}` : ""}`,
          form: "unfreeze",
          label: "Unfreeze...",
        }
      : { text: "No", form: "freeze", label: "Freeze..." },
    documents: documents(detail, o.now),
    testing: testing(detail),
    // folded to their first line, as the web lists them
    reviews: comments(
      { comments: (detail.comments ?? []).filter((/** @type {any} */ c) => c.type === "review") },
      o.now,
    ).map((/** @type {any} */ c) => ({ ...c, foldable: true })),
    sections: SECTIONS.map(([key, title]) => {
      const body = sectionText(tk, detail.comments, key).text;
      return {
        key,
        title,
        body,
        short: CLIPPED.includes(key) ? clip(body) : null,
        empty: body.trim() ? null : "None yet.",
        // Comments are edited nowhere; the description is a field of the ticket.
        editable: key === "description",
        reason: isClosed(tk) ? "A closed ticket cannot be changed any more." : null,
      };
    }),
    activity: {
      api: !o.activityServed,
      items: (o.activity ?? []).map((/** @type {any} */ a) => ({
        text: activityText(a),
        age: age(o.now - (toMs(a.created) ?? o.now)),
      })),
    },
    runs: runTrail(detail.runs, o.now),
  };
}
