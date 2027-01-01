// core/signal: how a view learns that something it draws changed. Module code runs once and is
// shared by every copy of the mod (Herdr's AGENTS.md), so one number and one promise reach them
// all: signal() raises the number and settles the promise, and each copy's loop (follow) wakes,
// takes what changed and redraws itself. The number closes the gap between two waits.
// A copy wakes inside the call of the copy that signalled, and what is started there (a request, a
// timer) ends with that copy: for an overlay, a moment later. So a loop starts nothing itself but
// through lasting(), which leaves it to the window's status block when an overlay woke it.
// `{ owner: null }` would not do: a closing copy cancels every task started in its scope, whoever
// owns it.
import { notify, props, run, setShared, shared } from "herdr";

let count = 0;
/** @type {Promise<number> | null} what everyone waiting for the next change shares */
let next = null;
/** @type {(count: number) => void} */
let wake = () => {};

/** How many changes there were. */
export const version = () => count;

/** Tells every copy that something changed. */
export function signal() {
  count += 1;
  next = null;
  wake(count);
}

/** The next change after `since` (a version), at once when there was one already.
 *  @param {number} since @returns {Promise<number>} the version then */
export function changed(since) {
  if (since < count) return Promise.resolve(count);
  next ??= new Promise((ok) => {
    wake = ok;
  });
  return next;
}

/** Sets a shared value the views act on and tells them; nothing when it is the same already.
 *  @param {string} key @param {any} value */
export function share(key, value) {
  if (JSON.stringify(value) === JSON.stringify(shared(key))) return;
  setShared(key, value);
  signal();
}

/** @type {Set<string>} the failures told: one that comes back with every change is told once */
const told = new Set();

/** Runs `fn`; what it throws is told and ends nothing else. @param {() => void} fn */
function guarded(fn) {
  try {
    fn();
  } catch (/** @type {any} */ e) {
    const body = String(e?.message ?? e);
    if (told.has(body)) return;
    told.add(body);
    notify({ title: "bakers: update failed", body, level: "error" });
  }
}

/**
 * Redraws the copy after every change, for as long as it is open; `fn` first does what the change
 * asks of it. `fn` signals only when something differs, else the loop never rests, and starts
 * requests and timers only through lasting(). The loop awaits nothing but the change: a sleep or a
 * request would be the waking copy's, and the loop would end with it.
 * @param {import("gpui-kit").AsyncContext} cx @param {(cx: import("gpui-kit").AsyncContext) => void} [fn]
 */
export function follow(cx, fn = () => {}) {
  let seen = version();
  const task = cx.spawn(async (cx) => {
    for (;;) {
      await changed(seen);
      // Herdr cannot stop a promise chain: a closed copy's loop ends itself.
      if (task.is_done()) return;
      seen = version();
      guarded(() => fn(cx));
      cx.notify();
    }
  });
}

const POLL_MS = 300;

/** Redraws the copy when what `look` returns has changed: for what nothing signals, such as the layout.
 *  Herdr itself redraws a view that read terminals() when the status of one changes. @param {import("gpui-kit").AsyncContext} cx @param {() => unknown} look */
export function poll(cx, look) {
  let seen = JSON.stringify(look());
  cx.timer.every(POLL_MS, (cx) => {
    const now = JSON.stringify(look());
    if (now === seen) return;
    seen = now;
    cx.notify();
  });
}

/** @typedef {(cx: import("gpui-kit").Context) => void} Work */

/** The command that has the status block take the work left. */
export const WORK = "work";
/** @type {Work[]} */
let left = [];

/** Runs `fn`, which starts requests or timers, in a copy that stays: now, or in the status block
 *  when an overlay's call is running. @param {import("gpui-kit").Context} cx @param {Work} fn */
export function lasting(cx, fn) {
  if (!props()?.overlay) return fn(cx);
  left.push(fn);
  if (left.length === 1) run(`bakers.${WORK}`); // one command takes it all
}

/** When the status block last took work: it does so once a second, also while it is hidden. */
let taken = 0;
/** After this long without it, in ms, a layout without the status block shows. */
const NOBODY_MS = 5000;

/**
 * Runs `fn`, a write and what follows it, to its end, also when the overlay that asks for it closes
 * meanwhile; call it in the overlay's own call (a click, a key). Without a status block to take it
 * the asking copy runs it: a write must not wait for nobody.
 * @template T @param {import("gpui-kit").Context} cx @param {() => Promise<T>} fn
 * @returns {Promise<T>} what `fn` gives
 */
export function finishing(cx, fn) {
  return new Promise((ok, no) => {
    /** @param {import("gpui-kit").Context} cx */
    const work = (cx) => void cx.spawn(() => fn().then(ok, no));
    if (Date.now() - taken < NOBODY_MS) lasting(cx, work);
    else work(cx);
  });
}

/** Runs what overlays' calls left; only for the status block. @param {import("gpui-kit").Context} cx */
export function takeWork(cx) {
  taken = Date.now();
  const all = left;
  left = [];
  for (const fn of all) guarded(() => fn(cx));
}

export function _resetForTests() {
  left = [];
  taken = 0;
  told.clear();
}
