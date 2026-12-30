// ticket/presenter/full: a whole ticket for its tab (R2-3): the header (identifier, state, Frozen,
// agent line), the title, the description and the comments.
import { age, firstLine, toMs } from "../../core/format.js";
import { activeRun } from "../rules.js";
import { agentLine } from "./field/agent-line.js";

const FOLDED = ["plan", "spec", "summary"];

/**
 * @param {any} detail the store's ticket detail
 * @param {{ terminal: any, now: number, needs?: { text: string, since: number | null } | null }} o
 */
export function full(detail, o) {
  const tk = detail.ticket;
  const record = { run: activeRun(detail.runs), runner: tk.runner };
  return {
    id: tk.identifier,
    state: tk.state,
    frozen: Boolean(tk.frozen),
    agent: agentLine(record, o.terminal, o.now, o.needs),
    title: tk.title ?? "",
    description: tk.description ?? "",
    comments: comments(detail, o.now),
    commentsHeading: `Comments ${(detail.comments ?? []).length}, newest last`,
  };
}

/** @param {any} detail @param {number} now */
export function comments(detail, now) {
  const list = detail.comments ?? [];
  return list.map((/** @type {any} */ c, /** @type {number} */ i) => ({
    key: c.id ?? String(i),
    meta: [c.author ?? "", c.type ?? "comment", age(now - (toMs(c.created) ?? now))],
    body: c.body ?? "",
    firstLine: firstLine(c.body),
    foldable: FOLDED.includes(c.type),
    loaded: c.loaded !== false,
  }));
}
