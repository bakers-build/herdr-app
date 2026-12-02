// ticket/bakery: the bakers tickets the Bakery shows: the open tickets on my conductors (scope "mine")
// or every open ticket I can read (scope "all"), each with project, labels, attention, its active
// run and the run's live terminal. One load at a time for every copy: the rows stay in memory (created on first
// use), and shared(KEY_REV) holds each scope's revision (when, whether it failed, how many rows), so every copy
// redraws after a load.
import { shared, setShared, terminals } from "herdr";
import { me, bakeryTickets, bakeryRuns, bakeryComments } from "./repository.js";
import { bakeryRow, bakeryRun } from "./model.js";
import { rank, cliOf } from "./presenter/bakery.js";
import { setting } from "../shell/store.js";

export const KEY_REV = "bakery.tickets.rev"; // { mine: Rev | null, all: Rev | null }
export const KEY_SCOPE = "bakers.scope"; // "mine" (default) | "all"
// Not "bakers.project": the bakers mod keeps its own current project there (cmd-K palette).
export const KEY_PROJECT = "bakery.tickets.project"; // a project uuid, or null for every project
const EVERY_MS = 20000;
const STALE_LOCK_MS = 15000; // a load stranded by a closed copy frees the lock after this

/** A scope's revision: when its last load or failure landed, whether it failed, and its row count.
 *  @typedef {{ at: number, error: boolean, count: number }} Rev */
/** @typedef {import("./model.js").BakeryData} BakeryData */
/** @type {{ mine: BakeryData | null, all: BakeryData | null, loading: Record<string, number | null> } | null} */
let mem = null;
const memory = () => (mem ??= { mine: null, all: null, loading: {} });
/** @param {string} which */
const scopeOf = (which) => (which === "all" ? "all" : "mine");
export const _resetForTests = () => (mem = null);
/** @param {string} which @param {BakeryData | null | undefined} d */
export const _setForTests = (which, d) => (memory()[scopeOf(which)] = d ?? null);
/** When each scope's load under way started (ms), null when none is. */
export const _loadingForTests = () => memory().loading;

/** Keeps a scope's result and publishes the revisions. @param {string} which @param {BakeryData} d */
function put(which, d) {
  const m = memory();
  m[scopeOf(which)] = d;
  /** @param {BakeryData | null} x @returns {Rev | null} */
  const rev = (x) => x && { at: x.at, error: Boolean(x.error), count: x.rows.length };
  setShared(KEY_REV, { mine: rev(m.mine), all: rev(m.all) });
}

/** At the owner's start: a revision whose rows memory lost (a Herdr start, a mod reload) goes; a fresh one stays. */
export function forgetRev() {
  if (!mem?.mine && !mem?.all && shared(KEY_REV) != null) setShared(KEY_REV, null);
}

export const scope = () =>
  (shared(KEY_SCOPE) ?? setting("bakers_scope")) === "all" ? "all" : "mine";
// Two sets: "mine" feeds the sidebar, Needs you, the switcher and the Asks, always; "all" only the Tickets list
// while its scope is All tickets.
/** @param {string} [which]
 *  @returns {BakeryData | null} */
export const data = (which = "mine") => memory()[scopeOf(which)];

/** @type {string | null} */
let meCache = null;
export const _resetMeForTests = () => (meCache = null);
async function whoAmI() {
  if (!meCache) meCache = await me();
  return meCache;
}

/** The live run terminal of a ticket on this computer or a connected machine (other than `except`), else null.
 *  @param {string} identifier @param {string | null} [except]
 *  @returns {import("./model.js").RunTerminal | null} */
export function runTerminalOf(identifier, except = null) {
  const t = terminals().find(
    (x) =>
      x?.state === "live" && x?.labels?.["bakers.ticket"] === identifier && x.address !== except,
  );
  return t
    ? { address: t.address, status: t.status ?? null, run: t.labels?.["bakers.run"] ?? null }
    : null;
}

/** One load, kept in memory. @param {string} [which] */
export async function load(which = "mine") {
  const mine = which === "mine";
  const uid = await whoAmI();
  // The open tickets with their attention (a field of the ticket), and their open runs: "mine" are the tickets on
  // my conductors, and their runs are those on my conductors (every open run without a known user: rows pick theirs).
  // "mine" reads the runs after the tickets, and not at all when there are none; "all" reads both at once.
  const ticketsRead = bakeryTickets(mine, uid);
  const [tickets, runs] = await Promise.all([
    ticketsRead,
    mine ? ticketsRead.then((t) => (t.length ? bakeryRuns(uid) : [])) : bakeryRuns(null),
  ]);
  const runOf = new Map();
  const byUuid = new Map(tickets.map((t) => [t.id, t.identifier]));
  for (const r of runs) {
    const id = byUuid.get(r.ticket_id?.id);
    if (id && !runOf.has(id)) runOf.set(id, bakeryRun(r));
  }
  const rows = tickets.map((t) => bakeryRow(t, runOf.get(t.identifier)));
  put(
    which,
    /** @type {BakeryData} */ ({
      at: Date.now(),
      me: { uuid: uid },
      scope: which,
      rows,
      error: null,
    }),
  );
}

/** Loads now unless a load is under way (another copy's included). @param {boolean} [force] @param {string} [which] */
export async function refresh(force = false, which = "mine") {
  const loading = memory().loading;
  const lock = loading[which];
  if (lock && Date.now() - lock < STALE_LOCK_MS) return;
  const d = data(which);
  if (!force && d && Date.now() - d.at < EVERY_MS) return;
  loading[which] = Date.now();
  try {
    await load(which);
  } catch (/** @type {any} */ e) {
    const prev = data(which);
    put(
      which,
      /** @type {BakeryData} */ ({
        ...(prev ?? { rows: [] }),
        at: Date.now(),
        error: String(e?.message ?? e),
      }),
    );
  } finally {
    loading[which] = null;
  }
}

// The Tickets list's scope; the other views stay on "mine".
/** @param {string} s */
export function setScope(s) {
  setShared(KEY_SCOPE, s);
  setShared(KEY_PROJECT, null);
  if (s === "all") void refresh(true, "all");
}

/** One ticket's row from either set, else null. @param {string} id */
export const findRow = (id) =>
  rows({ project: null }).find((x) => x.identifier === id) ??
  rows({ project: null, which: "all" }).find((x) => x.identifier === id) ??
  null;

/** The rows with their live terminal, attention first, then running, then by change.
 *  @param {{ project?: string | null, which?: string }} [opts]
 *  @returns {import("./model.js").BakeryRow[]} */
export function rows({
  project = /** @type {string | null | undefined} */ (shared(KEY_PROJECT)) ?? null,
  which = "mine",
} = {}) {
  const d = data(which);
  const out = (d?.rows ?? [])
    .filter((r) => !project || r.project.id === project)
    .map((r) => {
      const terminal = runTerminalOf(r.identifier);
      return { ...r, terminal, cli: terminal ? null : cliOf(r) };
    });
  return out.sort((a, b) => rank(a) - rank(b) || (b.changed ?? 0) - (a.changed ?? 0));
}

/** The projects of the loaded rows with counts, by name. @param {string} [which] */
export function projects(which = "mine") {
  const by = new Map();
  for (const r of data(which)?.rows ?? []) {
    const p = by.get(r.project.id) ?? { id: r.project.id, name: r.project.name, count: 0 };
    p.count++;
    by.set(r.project.id, p);
  }
  return [...by.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** The newest comments (5 unless the caller says), of a type or of any.
 *  @param {string} ticket @param {string} [type] @param {number} [newest] */
export const comments = async (ticket, type, newest = 5) => ({
  comments: await bakeryComments(ticket, type ? [type] : [], newest),
});
