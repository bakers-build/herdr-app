// ticket/changes: what a round of changes means for what is held. Pure: no reads, no store.
import { toMs } from "../core/format.js";
import { isActiveRun } from "../run/model.js";

/** @typedef {import("./model.js").Ticket} Ticket */

/** The facts of a row that hold one value. */
const FACTS = /** @type {const} */ ([
  "id",
  "identifier",
  "title",
  "state",
  "frozen",
  "frozen_at",
  "closed",
  "closed_date",
  "changed",
  "assignee",
  "claim_machine",
  "runner",
  "project",
  "type",
]);

/** Whether a row tells something else of a ticket's relations than the ticket shows: another title or state of a
 *  related one, or that it names the ticket as a blocker since, or no longer does.
 *  @param {import("./model.js").TicketDetail} ticket @param {Ticket} row */
export function relationMoved({ id, blockedBy = [], blocks, blocksError }, row) {
  const its = [...blockedBy, ...(blocks ?? [])].filter((r) => r.uuid === row.id);
  if (its.some((r) => r.state !== row.state || r.title !== row.title)) return true;
  // while it is not known what it blocks, every round would differ
  if (!blocks || blocksError) return false;
  const shown = blocks.some((r) => r.uuid === row.id);
  return shown !== (row.blockers ?? []).includes(id);
}

/** What of a run only a ticket read on its own knows (model.js). */
const OWN = ["executor", "folder", "runtime", "machine", "error_bytes"];

/** @param {any[] | undefined} list */
const sorted = (list) => [...(list ?? [])].sort();

/** A row as it compares: what the list reads and no more. A ticket read on its own knows more, such as
 *  a run's folder and the ended runs, and the server lists terms and runs in any order. @param {any} t */
const comparable = (t) => [
  ...FACTS.map((k) => t[k] ?? null),
  sorted(t.labels),
  sorted(t.blockers),
  (t.runs ?? [])
    .filter(isActiveRun)
    .sort((/** @type {any} */ a, /** @type {any} */ b) => (a.uuid < b.uuid ? -1 : 1))
    .map((/** @type {any} */ run) =>
      Object.entries(run)
        .filter(([k]) => !OWN.includes(k))
        .sort(([a], [b]) => (a < b ? -1 : 1)),
    ),
];

/** Whether two reads of a ticket draw the same row. @param {Ticket} a @param {Ticket} b */
export const sameRow = (a, b) => JSON.stringify(comparable(a)) === JSON.stringify(comparable(b));

/** Whether a ticket's runs lack one of those ended, or hold it as it was before its end.
 *  @param {any[]} runs @param {import("./repository.js").Ended[]} ended */
export const lacksEnd = (runs, ended) =>
  ended.some(
    (e) =>
      !runs.some(
        (r) =>
          r.uuid === e.uuid &&
          r.state === e.state &&
          r.closed === e.closed &&
          r.ended_at === e.ended_at &&
          r.error_bytes === e.error_bytes,
      ),
  );

/** @param {any} r a record */
const closedAt = (r) => toMs(r.closedDate) ?? 0;

/**
 * The closed tickets a list holds, with those of `changed` (records of the store): one held is
 * replaced, a reopened one goes, one closed since joins, the newest closing first.
 * @param {any[]} rows @param {any[]} changed
 * @param {string | undefined} project whose tickets the list holds; every project's without one
 * @param {boolean} [more] the server has older ones the list has not read: one older than its last
 *   row comes with them
 */
export function mergeClosed(rows, changed, project, more = false) {
  const last = rows.at(-1);
  const held = new Set(rows.map((r) => r.uuid));
  const news = new Map(changed.map((r) => [r.uuid, r]));
  const joins = [...news.values()].filter(
    (r) =>
      r.closed &&
      (project === undefined || r.project === project) &&
      (held.has(r.uuid) || !more || !last || closedAt(r) >= closedAt(last)),
  );
  return [...rows.filter((r) => !news.has(r.uuid)), ...joins].sort(
    (a, b) => closedAt(b) - closedAt(a),
  );
}

/** The comments held with those read again or new, oldest first; the same array when nothing differs.
 *  @param {any[]} before @param {any[]} found */
export function mergeComments(before, found) {
  const byId = new Map(before.map((c) => [c.id, c]));
  const news = found.filter(
    (c) => c.created && JSON.stringify(byId.get(c.id)) !== JSON.stringify(c),
  );
  if (!news.length) return before;
  for (const c of news) byId.set(c.id, c);
  return [...byId.values()].sort((a, b) => String(a.created).localeCompare(String(b.created)));
}

/** The runs or comments without those of `gone`; the same array when it holds none of them.
 *  @param {any[] | undefined} held @param {string[]} gone uuids */
export function without(held, gone) {
  const left = held?.filter((x) => !gone.includes(x.id ?? x.uuid));
  return left?.length === held?.length ? held : left;
}

/** What was deleted on the server, as long as a read that began before may still bring it back.
 *  Reads and deletions are numbered by one count. */
export function createGone() {
  /** @type {Map<string, number>} uuid -> when it was gone */
  const goneAt = new Map();
  /** @type {Set<number>} the reads that have not answered, also those past their deadline */
  const open = new Set();
  const forget = () => {
    const oldest = Math.min(...open); // Infinity without one
    for (const [id, at] of goneAt) if (at < oldest) goneAt.delete(id);
  };
  return {
    /** @param {number} seq the number of a read that begins */
    begin: (seq) => void open.add(seq),
    /** The read has answered and its answer was taken. @param {number} seq */
    end(seq) {
      if (open.delete(seq)) forget();
    },
    /** @param {string[]} ids @param {number} seq */
    add(ids, seq) {
      for (const id of ids) goneAt.set(id, seq);
      forget();
    },
    /** The runs or comments without those deleted after the read began. @param {any[] | undefined} held
     *  @param {number} seq the read's number */
    left: (held, seq) =>
      without(
        held,
        [...goneAt].filter(([, at]) => at > seq).map(([id]) => id),
      ),
  };
}
