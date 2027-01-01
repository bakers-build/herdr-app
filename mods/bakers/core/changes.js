// core/changes: what the server's numbered list (the tool bakers_change_list) names since the last
// answer: the entries added, changed or deleted, nothing of what they hold.
// A round (core/stale.js) asks it first. Where it names nothing, since the server has no such tool, the
// question failed or no number is known yet, the modules ask by time.
import { call } from "./cli.js";

/** Uuids by type, as the modules name their types (registry type "reads"): bb_run is "runs".
 *  @typedef {Record<string, string[]>} Uuids */
/**
 * @typedef {{ full: boolean, every: boolean, changed: Uuids | null, gone: Uuids, done(): void }} Changes
 *   full: the list cannot tell what was missed, everything has to be read
 *   every: the round speaks for all types, else only for those asked for
 *   changed: null: ask by time
 *   done: all of it was read; without it the next question names the same again
 * @typedef {{ full: boolean, last: number, operations: Map<string, Map<string, string>> }} Answer
 *   operations: type -> uuid -> what happened to it last
 */

/** @param {string} type the server's name */
const nameOf = (type) => `${type.replace(/^bb_/, "")}s`;
/** The most the tool gives at once, and after how many answers a full read is the shorter way. */
const LIMIT = 500;
const PAGES = 10;
/** After this long, in ms, the question has failed: a round still has time to ask by time. */
const TIMEOUT_MS = 10_000;

/** @type {number | null} the number to ask from */
let last = null;
/** Whether all before that number was read: not when a full read began before it was known. */
let sure = false;
/** Whether the server has the tool, as far as is known. */
let served = true;
/** The question for a first number under way. A copy that closes never answers: it counts for
 *  TIMEOUT_MS only. @type {{ at: number, over: Promise<void> } | null} */
let first = null;

export function _resetForTests() {
  last = null;
  sure = false;
  served = true;
  first = null;
}

/** What happened since `from`, to the end of the list. @param {number | null} from
 *  @returns {Promise<Answer>} */
async function ask(from) {
  /** @type {Answer["operations"]} */
  const operations = new Map();
  let at = from;
  for (let page = 0; page < PAGES; page++) {
    const args = at === null ? { limit: 1 } : { last: at, limit: LIMIT };
    const answer = await call("bakers_change_list", args, TIMEOUT_MS);
    at = Number(answer.last);
    if (answer.full_read) return { full: true, last: at, operations };
    for (const { type, uuid, operation } of answer.changes ?? []) {
      const name = nameOf(type);
      operations.set(name, (operations.get(name) ?? new Map()).set(uuid, operation));
    }
    if (!answer.more) return { full: false, last: at, operations };
  }
  return { ...(await ask(null)), full: true };
}

/** @param {any} error */
function failed(error) {
  if (!error?.unknownTool) return;
  served = false;
  last = null;
  sure = false;
}

/** Learns the number to ask from, unless one is known. Called with a full read, which does not wait for
 *  it; a server without the tool is asked again then. @returns {Promise<void>} never rejects */
export async function startList() {
  if (last !== null) return;
  if (!first || Date.now() - first.at >= TIMEOUT_MS) {
    const own = { at: Date.now(), over: Promise.resolve() };
    first = own;
    own.over = ask(null)
      .then((answer) => {
        served = true;
        last ??= answer.last;
      }, failed)
      .finally(() => {
        if (first === own) first = null;
      });
  }
  await first.over;
}

/** The uuids to read again or the deleted ones; types without any are left out.
 *  @param {Answer["operations"]} operations @param {boolean} deleted @returns {Uuids} */
function uuids(operations, deleted) {
  /** @type {Uuids} */
  const found = {};
  for (const [type, its] of operations) {
    const list = [...its].filter(([, o]) => (o === "deleted") === deleted).map(([uuid]) => uuid);
    if (list.length) found[type] = list;
  }
  return found;
}

/** @returns {Changes} what a round does that has to ask by time */
const byTime = () => ({ full: false, every: false, changed: null, gone: {}, done() {} });

/** What a round has to read. Never rejects. @returns {Promise<Changes>} */
export async function changes() {
  if (!served) return byTime();
  if (last === null) {
    await startList();
    if (last === null) return byTime();
    const done = () => {
      sure = true;
    };
    // The number came before the round asks by time: nothing falls between.
    return { ...byTime(), every: true, done };
  }
  /** @type {Answer} */
  let answer;
  try {
    answer = await ask(last);
  } catch (error) {
    failed(error);
    return byTime();
  }
  if (answer.full) {
    last = answer.last;
    sure = false;
    return { ...byTime(), full: true };
  }
  return {
    full: false,
    every: true,
    changed: sure ? uuids(answer.operations, false) : null,
    gone: uuids(answer.operations, true),
    done() {
      last = answer.last;
      sure = true;
    },
  };
}
