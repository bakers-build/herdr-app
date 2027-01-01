// core/stale: the one way to ask for a read. invalidate() notes what is stale; the modules, which
// register what they can read (registry type "reads"), read it: a full read and one entry at once, the
// changes of a type in rounds, one round at a time: each asks the server's list first (core/changes.js). Nothing here sends a request by the clock:
// serve() only looks at what was noted. What is not on screen is marked stale and read when opened.
import { changes, startList } from "./changes.js";
import { all } from "./registry.js";
import { lasting, signal } from "./signal.js";

/** @typedef {import("./changes.js").Uuids} Uuids */
/**
 * What a module reads.
 * @typedef {{ id: string, types: string[], onScreen(type: string): boolean,
 *   stale(type: string, full: boolean): void,
 *   read(o: { full: boolean, types: string[], changed: Uuids | null }): Promise<void>,
 *   drop(gone: Uuids): void, behind(): string[],
 *   one(type: string, id: string, o: { full: boolean }): Promise<unknown>,
 *   failed(error: unknown): void }} Reads
 *   stale: a type not on screen; full: its later read must be a full one
 *   read: the types on screen; it also marks what it holds of them but does not show. changed: the
 *     entries to read, null: ask by time
 *   behind: the types on screen whose last read failed: a round reads them, named or not
 *   drop: entries gone from the server, on screen or not
 *   one: full: begun together with a full read
 *   failed: `read` rejected or did not answer in time
 * @typedef {{ full: boolean, began: number, open: Set<Reads>, failed: boolean, done: () => void,
 *   over: () => void }} Round
 *   open: who has not answered yet; done: all that the server's list named was read
 */

/** How long a round gathers what is signalled in quick succession, in ms. */
const GATHER_MS = 250;
/** After this long without an answer a round has failed and the next may begin, in ms. */
const DEADLINE_MS = 30_000;

/** @type {Map<string, Set<string>>} type -> the entries asked for */
let ones = new Map();
/** @type {Set<string>} the types of which changes were signalled */
let wide = new Set();
/** When the first of them was. */
let since = 0;
/** Whether a full read is asked for. */
let full = false;
/** @type {Round | null} the round under way */
let round = null;
/** @type {number | null} when the last answer of a full read landed */
let done = null;

export function _resetForTests() {
  ones = new Map();
  wide = new Set();
  since = 0;
  full = false;
  round = null;
  done = null;
}

/** @returns {Reads[]} */
const modules = () => all("reads");

/**
 * Notes what is stale: everything, what changed of a type, or one entry. Noting the same twice is
 * silent, else a view that asks while it is told of a change would never rest. A type alone is
 * always silent: only the window's task waits for it, and nothing on screen has changed yet.
 * @param {string} [type] @param {string} [id]
 */
export function invalidate(type, id) {
  if (type === undefined) {
    if (refreshing()) return;
    full = true;
    wide.clear(); // the full read brings it
    return signal();
  }
  if (id === undefined) {
    if (full) return;
    if (!wide.size) since = Date.now();
    wide.add(type);
    return;
  }
  if (asked(type, id)) return;
  ones.set(type, (ones.get(type) ?? new Set()).add(id));
  signal();
}

/** Somebody wrote and nobody knows what: every type may have changed. */
export function written() {
  for (const { types } of modules()) for (const type of types) invalidate(type);
}

/** Whether the entry is noted and its read has not begun. @param {string} type @param {string} id */
export const asked = (type, id) => ones.get(type)?.has(id) ?? false;

/** Whether an entry or a full read is noted and has not begun. */
export const anyAsked = () => full || ones.size > 0;

/** Whether a full read is noted or open. */
export const refreshing = () => full || round?.full === true;

/** When the last full read in which everything answered was over; null before the first. */
export const fullAt = () => done;

/** A full read that did not begin here has answered: the start's own. @param {number} at */
export function fullDone(at) {
  done = at;
}

/** Ends the round: the next may begin. @param {Round} own */
function end(own) {
  if (round === own) {
    round = null;
    if (!own.failed) own.done();
    if (own.full) {
      if (!own.failed) done = Date.now();
      signal(); // the age, and that it is over
    }
  }
  own.over();
}

/** A module has answered; an expired or overtaken round changes nothing any more.
 *  @param {Round} own @param {Reads} module @param {unknown} [error] */
function landed(own, module, error) {
  if (round !== own || !own.open.delete(module)) return;
  if (error !== undefined) {
    own.failed = true;
    module.failed(error);
  }
  if (!own.open.size) end(own);
}

/** Fails who has not answered by the deadline. @param {number} now */
function expire(now) {
  const own = round;
  if (!own || now - own.began < DEADLINE_MS) return;
  for (const module of [...own.open])
    landed(
      own,
      module,
      Object.assign(
        new Error(`bakers offline: the server did not answer within ${DEADLINE_MS / 1000} s`),
        { offline: true },
      ),
    );
}

/** Begins a round, over the one under way. @param {boolean} all everything, in full
 *  @param {number} now @returns {Promise<void>} resolves when it is over */
function begin(all, now) {
  const overtaken = round;
  const types = wide;
  wide = new Set();
  /** @type {() => void} */
  let over = () => {};
  /** @type {Promise<void>} */
  const promise = new Promise((ok) => {
    over = ok;
  });
  /** @type {Round} */
  const own = {
    full: all,
    began: now,
    open: new Set(modules()),
    failed: false,
    done: () => {},
    over,
  };
  round = own;
  overtaken?.over();
  if (all) {
    void startList();
    spread(own, () => true, null);
  } else void list(own, types);
  return promise;
}

/** Asks the server's list what the round has to read. @param {Round} own @param {Set<string>} types those
 *  asked for */
async function list(own, types) {
  const { full, every, changed, gone, done } = await changes();
  if (round !== own) return; // expired, or a full read came over it
  if (full) {
    end(own);
    return invalidate();
  }
  own.done = done;
  if (Object.keys(gone).length) for (const module of modules()) module.drop(gone);
  const behind = changed ? modules().flatMap((module) => module.behind()) : [];
  const named = (/** @type {string} */ type) => type in (changed ?? {}) || behind.includes(type);
  spread(own, changed ? named : (type) => every || types.has(type), changed);
}

/** Has the modules read the round's types. @param {Round} own @param {(type: string) => boolean} has
 *  @param {Uuids | null} changed */
function spread(own, has, changed) {
  const all = own.full;
  own.open.clear();
  /** @type {[Reads, string[]][]} */
  const reads = [];
  for (const module of modules()) {
    const its = module.types.filter(has);
    const shown = its.filter((type) => module.onScreen(type));
    for (const type of its) if (!shown.includes(type)) module.stale(type, all);
    if (!shown.length) continue;
    own.open.add(module);
    reads.push([module, shown]);
  }
  for (const [module, shown] of reads)
    guarded(() => module.read({ full: all, types: shown, changed })).then(
      () => landed(own, module),
      (error) => landed(own, module, error ?? new Error("The read failed.")),
    );
  if (!reads.length) end(own);
}

/** `fn` called now; what it throws is a rejection. @param {() => Promise<unknown>} fn */
const guarded = async (fn) => {
  await fn();
};

/** Reads the entries and the full read asked for, all at the same time; never waits for a round of
 *  changes. Only for the long-lived copies. */
export async function serveAsked() {
  const all = full;
  const list = ones;
  full = false;
  ones = new Map();
  /** @type {Promise<unknown>[]} */
  const reads = all ? [begin(true, Date.now())] : [];
  /** The failure is the module's to keep. @param {Reads} module @param {string} type @param {string} id */
  const read = (module, type, id) =>
    guarded(() => module.one(type, id, { full: all })).catch(() => undefined);
  for (const module of modules())
    for (const type of module.types)
      for (const id of list.get(type) ?? []) reads.push(read(module, type, id));
  await Promise.all(reads);
}

/** The window's tick: begins what is due and ends what is overdue; looks only at what was noted.
 *  @param {number} [now] @returns {Promise<void>} resolves when what it began is over */
export async function serve(now = Date.now()) {
  expire(now);
  const reads = [serveAsked()];
  if (!round && wide.size && now - since >= GATHER_MS) reads.push(begin(false, now));
  await Promise.all(reads);
}

/** Has the entries and the full read asked for read, if any were. @param {import("gpui-kit").Context} cx */
export function serveIn(cx) {
  if (anyAsked()) lasting(cx, () => void serveAsked());
}
