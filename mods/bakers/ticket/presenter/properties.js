// ticket/presenter/properties: the rows of the tab Properties, in the order of ticket/placement.js: what
// the ticket is, what blocks it and what it blocks, its run and its code. How a row looks says what one can do with it: choose its value or add
// one in its picker (ticket/fields.js PICKS), type it, or only read it. Runner changes in Move to..., Recipe in
// Edit...
import { age, agentName, toMs } from "../../core/format.js";
import { activeRun } from "../../run/model.js";
import { estimateText } from "../estimate.js";
import { PANEL_PLACEMENT } from "../placement.js";
import { CLOSING, fieldEditable, fieldValue } from "../rules.js";

/**
 * @typedef {{ field: string, label: string, value: string | string[], empty: boolean, base?: any,
 *   look: "select" | "typed" | "chips" | "plain", reason: string | null, name?: string | null, mono?: boolean, beside?: string | null,
 *   below?: string | null, related?: Line[], add?: string, error?: string | null, none?: string | null, dot?: import("../../core/side.js").RowDot | null }} Row
 *   look: select and chips open the field's picker on `base`; reason: why not on a closed ticket; name: an
 *   identifier before the value; beside: said after it, muted; below: a line under it; related: the tickets it lists; add: what
 *   its + does; error: why the value is not known; none: what stands for an empty value instead of EMPTY
 * @typedef {{ uuid: string, identifier: string | null, title: string, state: string | null, over: boolean }} Line
 *   a related ticket; without an identifier it is one the reader may not see; over: done or cancelled
 */

/** What an empty field shows, muted. @type {Record<Row["look"], string>} */
const EMPTY = { select: "Select", typed: "Set estimate", chips: "None", plain: "None" };

/** The fields one changes here; the others are only read. @type {Record<string, Row["look"]>} */
const CHANGED = {
  assignee_user_id: "select",
  reviewers: "select",
  ticket_type: "select",
  priority: "select",
  labels: "chips",
  parent_id: "select",
  time_estimate: "typed",
  blocked_by: "chips",
};

/** bb_ticket priority: 1 High, 2 Medium, 3 Low; another number as itself. @param {unknown} p */
function priorityText(p) {
  if (p == null) return "-";
  return { 1: "High", 2: "Medium", 3: "Low" }[/** @type {1|2|3} */ (p)] ?? String(p);
}

const text = (/** @type {unknown} */ v) => (v == null || v === "" || v === "-" ? "" : String(v));

/** @param {any[] | undefined} users @param {any[] | undefined} names */
const people = (users, names) =>
  (users?.length ? users.map((/** @type {any} */ u) => u.name) : (names ?? [])).join(", ");

/** The parent, an epic as a rule. @param {any} tk */
function epic({ parent, parentTitle, parentType }) {
  const other = parent && parentType && parentType !== "epic";
  return { label: other ? "Parent" : "Epic", name: parent ?? null, value: parentTitle || parent };
}

/** Beside it: on which other machine, and since when it needs somebody, else since when it runs.
 *  @param {Shown} o */
function agent({ runs, since, machine, dot, now }) {
  const run = activeRun(runs ?? []);
  const start = since ?? toMs(run?.started_at);
  return {
    label: "Agent",
    value: run ? agentName(run.agent) : "",
    beside:
      [machine && `on ${machine}`, start === null ? null : age(now - start)]
        .filter(Boolean)
        .join(", ") || null,
    dot,
  };
}

/** @param {any} tk @param {number} now */
function frozen(tk, now) {
  const since = toMs(tk.frozen_at);
  return tk.frozen ? `Yes${since ? `, ${age(now - since)}` : ""}` : "No";
}

/** @param {import("../model.js").Related[] | undefined} tickets @returns {Line[]} */
const lines = (tickets) =>
  (tickets ?? []).map(({ uuid, identifier, title, state }) => ({
    uuid,
    identifier,
    title: identifier ? (title ?? "") : "A ticket you may not see",
    state,
    over: CLOSING.includes(state ?? ""),
  }));

/** @param {string} label @param {Line[]} related */
const relation = (label, related) => ({
  label,
  related,
  value: related.map((r) => r.identifier ?? r.title),
});

/** What each field shows. @type {Record<string, (tk: any, o: Shown) => Partial<Row>>} */
const FIELDS = {
  assignee_user_id: (tk) => ({
    label: "Assignee",
    value: text(tk.assigneeUser?.name ?? tk.assignee),
  }),
  reviewers: (tk) => ({ label: "Reviewers", value: people(tk.reviewerUsers, tk.reviewers) }),
  ticket_type: (tk) => ({ label: "Type", value: text(tk.type) }),
  priority: (tk) => ({ label: "Priority", value: text(priorityText(tk.priority || null)) }),
  labels: (tk) => ({ label: "Labels", value: tk.labels ?? [], add: "Add label" }),
  parent_id: epic,
  time_estimate: (tk) => ({ label: "Estimate", value: estimateText(tk.time_estimate) }),
  time_logged: (tk) => ({ label: "Spent", value: estimateText(tk.time_logged) }),
  blocked_by: (tk) => ({
    ...relation("Blocked by", lines(tk.blockedBy)),
    add: "Add a ticket that blocks this one",
  }),
  blocks: (tk) => ({
    ...relation("Blocks", lines(tk.blocks)),
    error: tk.blocksError,
    none: tk.blocks ? null : "Loading…",
  }),
  conductor_id: (_tk, { runner }) => ({
    label: "Runner",
    value: runner?.name,
    beside: runner?.text,
    below: runner?.waits ? "The ticket waits until it runs." : null,
  }),
  agent: (_tk, o) => agent(o),
  recipe: (tk) => ({ label: "Recipe", value: text(tk.recipe) }),
  frozen: (tk, { now }) => ({ label: "Frozen", value: frozen(tk, now) }),
  branch_name: (tk) => ({ label: "Branch", value: text(tk.branch_name), mono: true }),
  base_branch: (tk) => ({ label: "Target", value: text(tk.base_branch), mono: true }),
};

/** since: when the run began to need somebody, null when it does not; machine: where its terminal is, null for
 *  this computer
 *  @typedef {{ runs: any[], now: number, since: number | null, runner: { name: string, text: string, waits: boolean } | null,
 *   machine?: string | null, dot: import("../../core/side.js").RowDot | null }} Shown */

/** @param {any} tk @param {string} field @param {Shown} o @returns {Row} */
function rowOf(tk, field, o) {
  const shown = /** @type {Row} */ (FIELDS[field](tk, o));
  const empty = Array.isArray(shown.value) ? !shown.value.length : !shown.value;
  const changed = CHANGED[field];
  const reason = changed ? fieldEditable(tk, field) : null;
  const look = changed && !reason ? changed : "plain";
  return {
    ...shown,
    field,
    empty,
    value: empty ? (shown.none ?? EMPTY[look]) : shown.value,
    look,
    reason,
    ...(changed ? { base: fieldValue(tk, field) } : {}),
  };
}

/** The parts of the tab, each with its rows. @param {any} tk the ticket @param {Shown} o */
export const propertyParts = (tk, o) =>
  /** @type {const} */ ([
    [null, PANEL_PLACEMENT.properties],
    ["Relations", PANEL_PLACEMENT.relations],
    ["Run", PANEL_PLACEMENT.run],
    ["Code", PANEL_PLACEMENT.code],
  ]).map(([title, fields]) => ({ title, rows: fields.map((f) => rowOf(tk, f, o)) }));
