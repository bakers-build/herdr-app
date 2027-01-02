// ticket/store: the open tickets of every readable project, in memory, shared by every copy of
// the mod (created on first use, never at module top level, AGENTS.md). A refresh reads the open tickets with the
// selected one (also when closed), and their active runs, and derives from them since when each runs and
// whose runners the active runs are on. Beside them it reads the catalogs
// (labels and ticket types) of every readable workspace, for the menus and the label picker, in the background: the tickets never wait for them, a failed read is kept as its error, and onCatalog tells when
// one lands. After a change one ticket is read on its own (ticket), into the list and the details;
// after a signal only what changed since the server's newest known change is (readChanges,
// readComments). The list holds active runs only; the ended ones are in the details, and a detail that
// misses one a round names is stale. What is held of other tickets is then marked stale and read when it is opened.
// Every list and ticket read takes a number when it begins; for each ticket the one that began
// last wins, whatever order they answer in. A ticket has one read under way at a time.
// Loads run in the long-lived copies (the tree, the open ticket, the window task): Herdr ends a closed
// overlay's tasks, so a load started there may never answer; an overlay asks (requestRefresh,
// requestTicket), and reads what it shows itself apart from the store (peek).
import { setShared } from "herdr";
import { selectedTicket } from "./tabs.js";
import {
  LOAD_TIMEOUT_MS,
  loadProjects,
  projectChoices,
  projectError,
  workspaceOf,
} from "../project/state.js";
import { activeRun, isActiveRun } from "../run/model.js";
import * as repository from "./repository.js";
import { named } from "./model.js";
import { seconds, toMs } from "../core/format.js";
import { share, signal } from "../core/signal.js";
import { anyAsked, asked, invalidate, serveAsked, serveIn } from "../core/stale.js";
import { createGone, lacksEnd, mergeComments, relationMoved, sameRow, without } from "./changes.js";
import { classify } from "../core/errors.js";
import { isClosed, onMyRunner, runOwners, since, waitsForRunner } from "./rules.js";

export { LOAD_TIMEOUT_MS };

/** A write can become visible after a later one: changes are asked for from this much earlier, in s. */
const OVERLAP_S = 60;

/** The later of two points to ask from. @param {import("./repository.js").Since} a
 *  @param {import("./repository.js").Since} b */
const later = (a, b) => ({
  tickets: Math.max(a.tickets, b.tickets),
  runs: Math.max(a.runs, b.runs),
});

/** The failure of what did not answer within LOAD_TIMEOUT_MS. @param {string} what */
const noAnswer = (what) =>
  Object.assign(
    new Error(`bakers offline: ${what} did not load within ${LOAD_TIMEOUT_MS / 1000} s`),
    { offline: true },
  );

/** The failure with the ticket it is about, its kind kept (core/errors.js). @param {string} id @param {any} error */
const about = (id, error) => {
  const message = String(error?.message ?? error);
  return message.includes(id) ? error : Object.assign(new Error(`${id}: ${message}`), error);
};

/** What a refresh tells once its tickets landed; its failure needs nobody to hear it.
 *  @returns {{ promise: Promise<void>, ok: () => void, no: (error: unknown) => void }} */
function toLand() {
  /** @type {any} */
  const own = {};
  own.promise = new Promise((ok, no) => Object.assign(own, { ok, no }));
  own.promise.catch(() => undefined);
  return own;
}

/** A ticket read as what a panel shows. @param {any} ticket */
const detailOf = (ticket) => ({
  ticket,
  comments: ticket?.comments ?? [],
  runs: ticket?.runs ?? [],
});

/** Newest change first, as the server sorts the open tickets. @param {any[]} tickets */
const byChanged = (tickets) =>
  [...tickets].sort((a, b) => (toMs(b.changed) ?? 0) - (toMs(a.changed) ?? 0));

/**
 * One read of a ticket: its number and begin once it began, who waits for it, and the one read to
 * follow it when it was asked for again meanwhile.
 * @typedef {{ id: string, seq: number, started: number, promise: Promise<any>,
 *   ok: (detail: any) => void, no: (error: unknown) => void, next: Read | null }} Read
 */

/** A refresh reads older plans, specs and summaries without their body; one the user opened keeps it. @param {any} fresh @param {any} before */
function keepBodies(fresh, before) {
  const read = new Map(
    (before?.comments ?? [])
      .filter((/** @type {any} */ c) => c.loaded !== false)
      .map((/** @type {any} */ c) => [c.id, c]),
  );
  for (const c of fresh?.comments ?? []) {
    const old = read.get(c.id);
    if (c.loaded === false && old) Object.assign(c, { body: old.body, loaded: true });
  }
}

/**
 * The union of catalogs: their values and names; the error of the first only when none was read.
 * @param {(import("./filter.js").Catalog | undefined)[]} list @returns {import("./filter.js").Catalog | null}
 */
function unionOf(list) {
  const read = /** @type {import("./filter.js").Catalog[]} */ (list.filter(Boolean));
  if (!read.length) return null;
  const good = read.filter((c) => !c.error);
  if (!good.length) return read[0];
  const all = (/** @type {"labels" | "types"} */ k) => [...new Set(good.flatMap((c) => c[k]))];
  return {
    labels: all("labels"),
    types: all("types"),
    names: Object.assign({}, ...good.map((c) => c.names ?? {})),
    error: null,
  };
}

/** A listed project without a readable workspace: it has no catalog to wait for. @param {string} project */
const noWorkspace = (project) =>
  workspaceOf(project) === null && projectChoices().some((p) => p.uuid === project);

/** @returns {import("./filter.js").Catalog} the catalog of such a project: only why it is empty */
const NO_CATALOG = () => ({
  labels: [],
  types: [],
  names: {},
  error: new Error("The project's workspace could not be read."),
});

/** The catalog while the projects, which name the workspaces, could not be listed: why it is
 *  empty; null when their list did not fail. @returns {import("./filter.js").Catalog | null} */
const unlisted = () => (projectError() ? { ...NO_CATALOG(), error: projectError() } : null);

/**
 * @param {any} api the loaders (listOpen, listRuns, readTicket, newestChange, changedTickets,
 *   changedComments; listCatalog when served)
 * @param {{ now?: () => number, tabs?: () => string[], onCatalog?: (workspace: string) => void,
 *   workspaces?: () => Promise<string[]> | string[],
 *   workspacesOf?: (projects: string[]) => Promise<string[]> | string[] }} [options]
 *   tabs: identifiers read with the open tickets (the selected one); onCatalog: a catalog read
 *   landed; workspaces: the workspaces whose catalogs a refresh reads; workspacesOf: the same
 *   once the projects of the tickets read are known, one of them perhaps new
 */
export function createStore(api, options = {}) {
  const now = options.now ?? (() => Date.now());
  const tabs = options.tabs ?? (() => []);
  const workspaces = options.workspaces ?? (() => []);
  /** @type {Map<string, any>} uuid -> detail (a ticket read) */
  const details = new Map();
  /** @type {Map<string, any>} uuid -> derived facts from the list */
  const facts = new Map();
  /** Numbers the list and ticket reads as they begin. */
  let begun = 0;
  /** The newest refresh's number; an older one answering later is dropped. */
  let epoch = 0;
  /** The number of the refresh the list is from. */
  let listed = 0;
  /** @type {Map<string, number>} uuid -> the ticket read its place in the list is from, also for one that left */
  const rowAt = new Map();
  /** @type {Map<string, number>} uuid -> the read its detail is from */
  const detailAt = new Map();
  /** @type {Map<string, number>} uuid -> how often a read brought a different detail */
  const revs = new Map();

  /** @type {Map<string, { seq: number, started: number, late: boolean }>} uuid -> the newest search of what it
   *  blocks, until it answers; seq: its ticket read's; late: past the deadline */
  const searches = new Map();

  /** @type {Set<Read>} the ticket reads under way */
  const reading = new Set();
  /** @type {Map<string, { at: number, error: any }>} uuid (or identifier while unknown) -> why its last
   *  read failed */
  const failures = new Map();
  /** @type {Map<string, { at: number, error: any }>} uuid -> why reading its new comments alone failed: a
   *  read of the ticket that began before does not end it */
  const commentFailures = new Map();
  /** @type {import("./repository.js").Since | null} the newest changes the server told of; null before */
  let known = null;
  /** The newest round of changes, and why it failed; a later answer ends the failure. */
  let round = 0;
  /** @type {{ at: number, error: any } | null} */
  let behind = null;
  /** @type {Map<string, "all" | "comments">} uuid -> what of its detail is stale until it is opened */
  const marks = new Map();
  /** @type {Map<string, number>} uuid -> how often all of it became stale */
  const outdated = new Map();
  /** @type {Map<string, number>} uuid -> the newest read of its new comments that answered */
  const commentsAt = new Map();
  /** The deleted runs and comments, which an older answer may still hold. */
  const gone = createGone();
  const { left } = gone;
  /** @type {{ seq: number, tickets: Map<string, any> }} what rounds brought since the newest refresh for
   *  the closed tickets: those closed or opened again; seq: how often */
  let turned = { seq: 0, tickets: new Map() };
  /** @type {{ promise: Promise<void>, ok: () => void, no: (error: unknown) => void } | null} the newest
   *  refresh's tickets */
  let landing = null;
  /** @type {(() => void)[]} who waits for the newest refresh to answer or expire */
  let waiting = [];
  /** The newest refresh and its user read are over: the deadline goes, whoever waits is released. */
  const over = () => {
    store.started = null;
    const all = waiting;
    waiting = [];
    for (const release of all) release();
  };
  /** @type {Map<string, number>} workspace -> its newest catalog read; an older one landing later is dropped */
  const catalogReads = new Map();
  /** @type {Promise<void> | null} the user read under way; at most one at a time */
  let readingUser = null;
  /** Reads the signed-in user while there is none. */
  const readUser = () => {
    if (store.user || readingUser) return readingUser;
    /** @type {Promise<void>} */
    const own = Promise.resolve().then(async () => {
      /** @type {any} */
      let user = null;
      try {
        user = (await api.currentUser?.()) ?? null;
      } catch {
        user = null;
      }
      if (readingUser === own) readingUser = null;
      if (!user) return;
      store.user = user;
      signal();
    });
    readingUser = own;
    return own;
  };
  /** A workspace's catalog, or its error with no values; null when the api serves none. @param {string} workspace */
  const readCatalog = async (workspace) => {
    if (!api.listCatalog) return null;
    try {
      const c = await api.listCatalog(workspace);
      return { labels: c?.labels ?? [], types: c?.types ?? [], names: c?.names ?? {}, error: null };
    } catch (error) {
      return { labels: [], types: [], names: {}, error };
    }
  };
  /** Every term name any catalog read knows, by term uuid. */
  const names = () => unionOf([...store.catalogs.values()])?.names;
  /** Reads the catalogs of the given workspaces; each landing names the held tickets' terms. @param {string[]} list */
  const readCatalogs = (list) =>
    Promise.all(
      list.map(async (workspace) => {
        const seq = (catalogReads.get(workspace) ?? 0) + 1;
        catalogReads.set(workspace, seq);
        const read = await readCatalog(workspace);
        if (!read || catalogReads.get(workspace) !== seq) return;
        // A failed read keeps the last good catalog of the workspace; the error shows only without one.
        const before = store.catalogs.get(workspace);
        if (!read.error || !before || before.error) store.catalogs.set(workspace, read);
        const known = names();
        store.tickets = store.tickets.map((/** @type {any} */ t) => named(t, known));
        // a panel read before the catalog arrived holds bare term refs too
        for (const [k, d] of details) details.set(k, { ...d, ticket: named(d.ticket, known) });
        signal();
        options.onCatalog?.(workspace);
      }),
    ).then(() => undefined);
  /** Reads the catalogs that tickets' projects bring and no read holds yet, after those under way.
   *  @param {any[]} tickets */
  const readNewCatalogs = (tickets) => {
    const of = options.workspacesOf;
    if (!of) return;
    const projects = tickets.map((t) => t.project).filter(Boolean);
    store.catalogRead = store.catalogRead
      .then(() => of([...new Set(/** @type {string[]} */ (projects))]))
      .then((/** @type {string[]} */ list) =>
        readCatalogs(list.filter((w) => !store.catalogs.has(w))),
      )
      .catch(() => undefined);
  };
  /** The key a ticket is held under: its uuid once known. @param {string} id */
  const keyOf = (id) => store.byId(id)?.uuid ?? store.cached(id)?.ticket?.id ?? id;

  /** Makes these the listed tickets and derives their facts. @param {any[]} tickets */
  const list = (tickets) => {
    store.tickets = byChanged(tickets);
    facts.clear();
    for (const t of store.tickets)
      facts.set(t.id, {
        since: since(t.runs),
        runs: (t.runs ?? []).filter(isActiveRun),
        run: activeRun(t.runs),
        runOwners: runOwners(t.runs),
      });
  };

  /** Whether the list holds no such ticket: a closed one stays only while it is selected, as a
   *  refresh holds it. @param {any} ticket */
  const leaves = (ticket) => isClosed(ticket) && !tabs().includes(ticket.identifier);

  /** Puts tickets read into the list, each in its place, so that no row moves under the mouse; the
   *  others stay the same objects. @param {any[]} tickets */
  const place = (tickets) => {
    const rows = new Map(
      tickets.map(({ comments: _comments, description: _description, runs, ...row }) => [
        row.id,
        { ...row, runs: (runs ?? []).filter(isActiveRun) },
      ]),
    );
    const read = new Set(rows.keys());
    const held = store.tickets.map((/** @type {any} */ t) => {
      const row = rows.get(t.id);
      rows.delete(t.id);
      return row ?? t;
    });
    list([...held, ...rows.values()].filter((t) => !read.has(t.id) || !leaves(t)));
  };

  /** What of a detail, held or being read, is stale until it is opened. @param {string} key
   *  @param {"all" | "comments"} what @param {string} [id] its identifier: a first read may know no more
   *  @returns {boolean} whether all of it became stale with this */
  const mark = (key, what, id = key) => {
    if (!details.has(key) && !underWay(key) && !underWay(id)) return false;
    if (marks.get(key) === "all") return false;
    marks.set(key, what);
    if (what === "all") outdated.set(key, (outdated.get(key) ?? 0) + 1);
    return what === "all";
  };

  /** Why the ticket's last read failed, all of it. @param {string} id */
  const failed = (id) => failures.get(keyOf(id)) ?? failures.get(id);

  /** Notes a ticket that closed or opened again for the closed tickets' pages.
   *  @param {any} ticket @param {boolean} listed whether the list held it
   *  @returns {boolean} whether that is news */
  const turn = (ticket, listed) => {
    const before = turned.tickets.get(ticket.id);
    if (!isClosed(ticket) && listed && !before) return false;
    if (before && sameRow(before, ticket)) return false;
    turned.tickets.set(ticket.id, ticket);
    return true;
  };

  /** Has a changed ticket's detail read: the selected one's now, another held one's when it is opened.
   *  @param {any} ticket @returns {boolean} whether it waits for that since now */
  const outdate = (ticket) => {
    if (!tabs().includes(ticket.identifier)) return mark(ticket.id, "all", ticket.identifier);
    store.ticket(ticket.id).catch(() => undefined);
    return false;
  };

  /** Whether the ticket's detail lacks one of these ended runs, or has it as it was before; a first
   *  read under way may lack any. One that came and went between two rounds changes no row.
   *  @param {any} ticket @param {import("./repository.js").Ended[]} ended */
  const missesEnd = (ticket, ended) => {
    const detail = details.get(ticket.id);
    if (!detail)
      return ended.length > 0 && Boolean(underWay(ticket.id) ?? underWay(ticket.identifier));
    return lacksEnd(detail.runs, ended);
  };

  /** Takes one ticket of a round. One that is as it was changes nothing, but it is as new as this read.
   *  @param {any} ticket @param {import("./repository.js").Ended[]} ended @param {number} seq */
  const takeOne = (ticket, ended, seq) => {
    rowAt.set(ticket.id, seq);
    const held = store.tickets.find((/** @type {any} */ t) => t.id === ticket.id);
    const turns = turn(ticket, Boolean(held));
    const before = held ?? details.get(ticket.id)?.ticket;
    const same = Boolean(before) && sameRow(before, ticket);
    // told once: an open Spaces dialog hears of it
    const reads = !same || missesEnd(ticket, ended);
    const told = reads && outdate(ticket);
    return { ticket, turns, told, reads, moves: !same || Boolean(held) === leaves(ticket) };
  };

  /** Has the tickets read again whose relations `moved` tells of, but for those in `others`, whose read
   *  is asked for already. @param {(ticket: any) => boolean} moved @param {Set<string>} others
   *  @param {number} seq what was read later knows it
   *  @returns {boolean} whether one waits for that since now */
  const outdateRelated = (moved, others, seq) =>
    [...details.values()]
      .map((d) => d.ticket)
      .filter((t) => !others.has(t.id) && (detailAt.get(t.id) ?? 0) < seq && moved(t))
      .map(outdate)
      .some(Boolean);

  /** Takes the tickets of a round. @param {any[]} answer
   *  @param {Map<string, import("./repository.js").Ended[]>} ended by ticket
   *  @param {number} seq the round's number */
  const take = (answer, ended, seq) => {
    const taken = answer
      .map((t) => named({ ...t, runs: left(t.runs, seq) }, names()))
      .filter((t) => seq > Math.max(rowAt.get(t.id) ?? 0, listed))
      .map((t) => takeOne(t, left(ended.get(t.id), seq) ?? [], seq));
    const asked = new Set(taken.filter((t) => t.reads).map((t) => t.ticket.id));
    const related = outdateRelated(
      (ticket) => taken.some((t) => relationMoved(ticket, t.ticket)),
      asked,
      seq,
    );
    const turns = taken.some((t) => t.turns);
    const placed = taken.filter((t) => t.moves).map((t) => t.ticket);
    if (turns) turned.seq += 1;
    const drawn = placed.filter((t) => store.byId(t.id) || !leaves(t));
    if (drawn.length) {
      place(drawn);
      readNewCatalogs(drawn.filter((t) => !store.catalogs.has(workspaceOf(t.project))));
    }
    if (turns || drawn.length || related || taken.some((t) => t.told)) signal();
  };

  /** Takes a refresh's answer. A ticket whose own read or round began after it keeps what that brought.
   *  @param {any[]} tickets @param {Map<string, any[]>} runs @param {number} seq */
  const landAll = (tickets, runs, seq) => {
    const terms = names();
    const newer = (/** @type {any} */ t) => (rowAt.get(t.id) ?? 0) > seq;
    listed = seq;
    list([
      // The runs are read apart: every consumer still sees each ticket's runs on the ticket.
      ...tickets
        .filter((t) => !newer(t))
        .map((t) => named({ ...t, runs: left(runs.get(t.id) ?? [], seq) }, terms)),
      ...store.tickets.filter(newer),
    ]);
    if (behind && behind.at < seq) behind = null;
    for (const held of [failures, commentFailures])
      for (const [key, f] of held) if (f.at < seq) held.delete(key);
  };

  /** Takes a ticket's answer into the details and the list, each unless it holds a later read's.
   *  @param {any} answer @param {number} seq the read's number */
  const land = (answer, seq) => {
    const its = { comments: left(answer.comments, seq), runs: left(answer.runs, seq) };
    const uuid = answer.id;
    // what it blocks comes after it (landBlocks): until then what was known stands
    const { blocks, blocksError } = details.get(uuid)?.ticket ?? {};
    const ticket = named({ ...answer, ...its, blocks, blocksError }, names());
    if (seq > Math.max(rowAt.get(uuid) ?? 0, listed)) {
      rowAt.set(uuid, seq);
      place([ticket]);
    }
    const before = details.get(uuid);
    if (seq < (detailAt.get(uuid) ?? 0)) return before;
    keepBodies(ticket, before);
    // Comments read after this read began know more than its answer.
    if (before && seq < (commentsAt.get(uuid) ?? 0)) {
      const read = before.comments.filter((/** @type {any} */ c) => c.loaded !== false);
      ticket.comments = mergeComments(ticket.comments ?? [], read);
    }
    const detail = detailOf(ticket);
    details.set(uuid, detail);
    detailAt.set(uuid, seq);
    // marked while only its identifier was known
    const early = marks.get(ticket.identifier);
    if (early && marks.delete(ticket.identifier)) mark(uuid, early);
    if (JSON.stringify(detail) !== JSON.stringify(before))
      revs.set(uuid, (revs.get(uuid) ?? 0) + 1);
    for (const held of [failures, commentFailures])
      for (const key of [uuid, ticket.identifier])
        if ((held.get(key)?.at ?? seq) <= seq) held.delete(key);
    if (!store.catalogs.has(workspaceOf(ticket.project))) readNewCatalogs([ticket]);
    signal();
    return detail;
  };

  /** Asks the server for one ticket. @param {string} id */
  const ask = async (id) => {
    const row = store.byId(id);
    return row ? api.readTicket(row.uuid, true) : api.readTicket(id);
  };

  /** What a ticket blocks, or why that is not known. @param {string} uuid */
  const blocksOf = (uuid) =>
    api.readBlocks(uuid).then(
      (/** @type {import("./model.js").Related[]} */ blocks) => ({ blocks, blocksError: null }),
      (/** @type {unknown} */ e) => ({
        blocks: [],
        blocksError: classify(e)?.message ?? String(e),
      }),
    );

  /** Puts what a ticket blocks into its detail. @param {string} uuid @param {object} its blocks, blocksError */
  const putBlocks = (uuid, its) => {
    const held = details.get(uuid);
    if (!held) return;
    const detail = { ...held, ticket: { ...held.ticket, ...its } };
    if (JSON.stringify(detail) === JSON.stringify(held)) return;
    details.set(uuid, detail);
    revs.set(uuid, (revs.get(uuid) ?? 0) + 1);
    signal();
  };

  /** Takes the search's answer once it is there; the ticket read beside it waits for none, and a later read's
   *  search takes over. @param {string} uuid @param {number} seq the read's number
   *  @param {ReturnType<typeof blocksOf>} search */
  const landBlocks = async (uuid, seq, search) => {
    if (seq < (detailAt.get(uuid) ?? 0)) return;
    searches.set(uuid, { seq, started: now(), late: false });
    const its = await search;
    if (searches.get(uuid)?.seq !== seq) return;
    searches.delete(uuid);
    putBlocks(uuid, its);
  };

  /** Asks for an opened ticket and what it blocks, both at once where its uuid is known. @param {Read} read */
  const askAll = async ({ id, seq }) => {
    const uuid = store.byId(id)?.uuid ?? store.cached(id)?.ticket?.id;
    const search = uuid ? blocksOf(uuid) : null;
    const answer = await ask(id);
    const detail = land(answer, seq);
    void landBlocks(answer.id, seq, search ?? blocksOf(answer.id));
    return detail;
  };

  /** A read that has not begun. @param {string} id @returns {Read} */
  const toRead = (id) => {
    const read = /** @type {Read} */ ({ id, seq: 0, started: 0, next: null });
    read.promise = new Promise((ok, no) => Object.assign(read, { ok, no }));
    return read;
  };

  /** Frees the ticket for the read waiting behind this one; false when the deadline already did.
   *  @param {Read} read */
  const end = (read) => {
    if (!reading.delete(read)) return false;
    if (read.next) begin(read.next);
    return true;
  };

  /** Who waits is told; it is a failure to show only while nothing newer has landed for the ticket.
   *  @param {Read} read @param {unknown} error */
  const failRead = (read, error) => {
    if (!end(read)) return;
    const key = keyOf(read.id);
    if (read.seq > Math.max(listed, detailAt.get(key) ?? 0))
      failures.set(key, { at: read.seq, error: about(nameOf(read.id), error) });
    read.no(error);
    signal();
  };

  /** @param {Read} read */
  const begin = (read) => {
    marks.delete(keyOf(read.id)); // now, not with the answer: a failure starts no loop
    read.seq = ++begun;
    read.started = now();
    reading.add(read);
    gone.begin(read.seq);
    // An answer past the deadline still counts where no later read has answered.
    askAll(read)
      .then(
        (detail) => end(read) && read.ok(detail),
        (error) => failRead(read, error),
      )
      .finally(() => gone.end(read.seq));
  };

  /** The read of the ticket under way. @param {string} id */
  const underWay = (id) => {
    const key = keyOf(id);
    return [...reading].find((r) => keyOf(r.id) === key) ?? null;
  };

  /** The identifier to name a ticket by. @param {string} id */
  const nameOf = (id) => store.byId(id)?.id ?? store.cached(id)?.ticket?.identifier ?? id;

  /** The project of a ticket held in the list or as a detail. @param {string} id @returns {string | null} */
  const knownProject = (id) => store.byId(id)?.project ?? store.cached(id)?.ticket?.project ?? null;
  /** @type {any} */
  const store = {
    tickets: [],
    error: null,
    loading: false,
    /** @type {number | null} when the newest refresh began; null once it is over or expired */
    started: null,
    /** @type {number | null} when the last refresh answered */
    updated: null,
    /** @type {{ uuid: string, name: string, names: string[] } | null} the signed-in user */
    user: null,
    /** @type {Map<string, import("./filter.js").Catalog>} workspace uuid -> its labels and types */
    catalogs: new Map(),
    /** @type {Promise<void>} the catalog reads under way (tests await them) */
    catalogRead: Promise.resolve(),

    /** The first load; the same reads as a refresh. */
    async load() {
      await store.refresh();
    },

    /** A refresh, for who waits for the tickets only: rejects when they fail, do not answer in time or
     *  a newer refresh took over. @returns {Promise<void>} */
    readAll() {
      void store.refresh();
      return /** @type {NonNullable<typeof landing>} */ (landing).promise;
    },

    /** Reads the open tickets and the selected one's detail, then the signed-in user while it is
     *  unknown (a failed read is retried). A refresh answering after a newer one is dropped; a
     *  ticket whose own read began after it keeps what that read brought. */
    async refresh() {
      const seq = ++begun;
      gone.begin(seq);
      epoch = seq;
      store.loading = true;
      store.started = now();
      landing?.no(new Error("A newer refresh took over."));
      const own = toLand();
      landing = own;
      turned = { seq: turned.seq, tickets: new Map() };
      const open = tabs();
      // Without its answer the next round asks from the point known before, and finds the same twice.
      const point = Promise.resolve(api.newestChange?.()).catch(() => null);
      const reads = Promise.all([api.listOpen(open), api.listRuns(open), point]);
      // The list does not wait for it; its failure is told by failure().
      for (const id of open) store.ticket(id).catch(() => undefined);
      signal();
      store.catalogRead = Promise.resolve(workspaces())
        .catch(() => [])
        .then((list) => readCatalogs(list));
      try {
        const [tickets, runs, newest] = await reads;
        if (seq !== epoch) return;
        landAll(tickets, runs, seq);
        if (newest) known = newest;
        store.error = null;
        store.updated = now();
        readNewCatalogs(store.tickets);
      } catch (e) {
        if (seq !== epoch) return;
        store.error = e;
        own.no(e);
      } finally {
        gone.end(seq);
      }
      own.ok(); // settled already when it failed
      store.loading = false;
      signal();
      await readUser();
      if (seq === epoch) over();
    },

    /** Reads what changed since the newest change known, of tickets and of runs, or those named. Before a
     *  refresh has told that time, the one under way comes first; without one a refresh is all there is.
     *  @param {import("../core/changes.js").Uuids | null} [named]
     *  @returns {Promise<void>} rejects when it fails; the next one then asks from the same time */
    async readChanges(named = null) {
      if (!known && store.loading) await landing?.promise;
      const from = known;
      if (!from) return store.readAll();
      const seq = ++begun;
      round = seq;
      gone.begin(seq);
      const ago = (/** @type {number} */ s) => Math.max(0, s - OVERLAP_S);
      try {
        const since = { tickets: ago(from.tickets), runs: ago(from.runs) };
        const { tickets, ended, newest } = await api.changedTickets(since, named);
        // what is known may have grown meanwhile, and an old answer never takes it back
        known = later(known ?? from, newest);
        const cleared = behind !== null && behind.at <= seq;
        if (cleared) behind = null;
        take(tickets, ended, seq);
        if (cleared) signal();
      } catch (e) {
        store.fallBehind(e, seq);
        throw e;
      } finally {
        gone.end(seq);
      }
    },

    /** Whether the newest round of changes failed. */
    isBehind: () => behind !== null,

    /** Why the list may not be what the server has; a single ticket's failure is none of it. */
    listError: () => store.error ?? behind?.error ?? null,

    /** Keeps why the changes could not be read, until a later answer.
     *  @param {any} error @param {number} [seq] the round's number; without it the newest one's, which
     *  did not answer in time */
    fallBehind(error, seq = round) {
      if (error === store.error || seq <= listed || (behind && behind.at >= seq)) return;
      behind = { at: seq, error };
      signal();
    },

    /** Reads the comments written or edited since the newest one held, into the ticket's detail. Without
     *  a detail its first read comes first, which may have begun before they were written. @param {string} id @returns {Promise<void>} */
    async readComments(id) {
      if (!store.cached(id)) await store.readsOver(id);
      const held = store.cached(id);
      const uuid = held?.ticket?.id;
      if (!held || marks.get(uuid) === "all") return;
      marks.delete(uuid);
      const seq = ++begun;
      const newest = Math.max(
        0,
        ...held.comments.map((/** @type {any} */ c) => seconds(c.created) ?? 0),
      );
      /** @type {any[]} */
      let found;
      gone.begin(seq);
      try {
        found = left(await api.changedComments(uuid, Math.max(0, newest - OVERLAP_S)), seq) ?? [];
      } catch (e) {
        if (seq > Math.max(detailAt.get(uuid) ?? 0, listed)) {
          commentFailures.set(uuid, { at: seq, error: about(nameOf(uuid), e) });
          signal();
        }
        throw e;
      } finally {
        gone.end(seq);
      }
      if (seq < Math.max(detailAt.get(uuid) ?? 0, commentsAt.get(uuid) ?? 0)) return;
      commentsAt.set(uuid, seq);
      // that of the whole ticket stays until all of it is read
      const healed = (commentFailures.get(uuid)?.at ?? seq) < seq;
      if (healed) commentFailures.delete(uuid);
      const { ticket, comments: before, ...rest } = details.get(uuid);
      const comments = mergeComments(before, found);
      if (comments !== before) {
        details.set(uuid, { ...rest, ticket: { ...ticket, comments }, comments });
        revs.set(uuid, (revs.get(uuid) ?? 0) + 1);
        signal();
      } else if (healed) signal();
    },

    /** Drops what is gone from the server; a read under way that began before does not bring a ticket
     *  back. The selected one is asked for once more, which tells why it is gone.
     *  @param {import("../core/changes.js").Uuids} gone */
    drop({ tickets = [], runs = [], comments = [] }) {
      const seq = ++begun;
      gone.add([...runs, ...comments], seq);
      const open = tabs().filter((tab) => tickets.includes(keyOf(tab)));
      const kept = open.map(keyOf).filter((id) => details.has(id));
      for (const id of tickets) {
        rowAt.set(id, seq);
        // closed lists drop what is not closed any more
        turned.tickets.set(id, { id, closed: false });
        if (kept.includes(id)) continue;
        for (const held of [details, marks, failures, commentFailures]) held.delete(id);
      }
      if (tickets.length) turned.seq += 1;
      const rest = store.tickets
        .filter((/** @type {any} */ t) => !tickets.includes(t.id))
        .map((/** @type {any} */ t) => {
          const its = without(t.runs, runs);
          return its === t.runs ? t : { ...t, runs: its };
        });
      const moved = (/** @type {any} */ t, /** @type {number} */ i) => t !== store.tickets[i];
      let hit = tickets.length > 0 || rest.some(moved);
      if (hit) list(rest);
      for (const [id, d] of details) {
        const its = { comments: without(d.comments, comments), runs: without(d.runs, runs) };
        if (its.comments === d.comments && its.runs === d.runs) continue;
        details.set(id, { ...d, ...its, ticket: { ...d.ticket, ...its } });
        revs.set(id, (revs.get(id) ?? 0) + 1);
        hit = true;
      }
      const names = (/** @type {any} */ t) =>
        [...(t.blockedBy ?? []), ...(t.blocks ?? [])].some((r) => tickets.includes(r.uuid));
      if (outdateRelated(names, new Set(tickets), seq)) hit = true;
      // By the tab's identifier: without a detail nothing tells the uuid any more, nor its failure.
      for (const tab of open) store.ticket(tab).catch(() => undefined);
      if (hit) signal();
    },

    /** Marks the comments of every detail held or being read as stale: nobody asked for theirs. */
    markStale() {
      const keys = [...details.keys(), ...[...reading].map((r) => keyOf(r.id))];
      for (const key of new Set(keys)) mark(key, "comments");
    },

    /** What of the ticket's detail is stale and is read when it is opened. Comments alone are only with a
     *  detail held: before, there is nothing to read them into, and who asks for them would ask again
     *  with every redraw. @param {string} id @returns {"all" | "comments" | null} */
    staleOf(id) {
      const what = marks.get(keyOf(id)) ?? null;
      return what === "comments" && !store.cached(id) ? null : what;
    },

    /** How often all of the ticket's detail became stale: a higher number asks for a read.
     *  @param {string} id */
    outdated: (id) => outdated.get(keyOf(id)) ?? 0,

    /** Records of the tickets that closed or opened again in the rounds since the newest refresh; seq is
     *  a higher number once there are more. @returns {{ seq: number, rows: any[] }} */
    closedChanges: () => ({
      seq: turned.seq,
      rows: [...turned.tickets.values()].map((t) => store.row(t)),
    }),

    /** Resolves when the newest refresh is over or expires, also one begun after this call.
     *  @returns {Promise<void>} */
    settled() {
      return store.started === null ? Promise.resolve() : new Promise((ok) => waiting.push(ok));
    },

    /** Ends what has outlived LOAD_TIMEOUT_MS; a late answer still counts. The newest refresh:
     *  failed when its tickets did not answer, else only its user read hangs. A ticket read:
     *  failed, and its ticket free for the next one. @returns {boolean} whether any ended */
    expire() {
      const late = (/** @type {number} */ started) => now() - started >= LOAD_TIMEOUT_MS;
      const refresh = store.started !== null && late(store.started);
      const reads = [...reading].filter((r) => late(r.started));
      if (refresh) {
        if (store.loading) {
          store.error = noAnswer("the tickets");
          landing?.no(store.error);
        }
        store.loading = false;
        readingUser = null; // a hanging user read holds no later refresh: that one reads anew
        over();
        signal();
      }
      for (const r of reads) failRead(r, noAnswer(nameOf(r.id)));
      const slow = [...searches].filter(([, s]) => !s.late && late(s.started));
      for (const [uuid, s] of slow) {
        s.late = true;
        const error = noAnswer(`what ${nameOf(uuid)} blocks`);
        putBlocks(uuid, { blocks: [], blocksError: classify(error)?.message });
      }
      return refresh || reads.length + slow.length > 0;
    },

    /** Keeps why a ticket could not be read, until it is read or refreshed.
     *  @param {string} id @param {unknown} error */
    fail(id, error) {
      failures.set(keyOf(id), { at: begun, error: about(nameOf(id), error) });
      signal();
    },

    /** The failure to show: the refresh's, else that of the first failed ticket in the list or
     *  selected, which names it. */
    failure() {
      const shown = (/** @type {string} */ key) =>
        store.byId(key) || tabs().some((id) => id === key || keyOf(id) === key);
      const own = [...failures, ...commentFailures].find(([key]) => shown(key));
      return store.error ?? behind?.error ?? own?.[1].error ?? null;
    },

    /** Why the ticket's last read failed; null once it was read or refreshed.
     *  @param {string} id */
    failureOf(id) {
      return (failed(id) ?? commentFailures.get(keyOf(id)))?.error ?? null;
    },

    /** The number of the ticket's own read when it failed and none has answered since: all of it is to be
     *  read again. Else null, also when only its comments failed. @param {string} id */
    owed: (id) => failed(id)?.at ?? null,

    /** The union of the given workspaces' catalogs; null while none of them is read.
     *  @param {string[]} list workspace uuids */
    catalogFor(list) {
      return unionOf(list.map((w) => store.catalogs.get(w)));
    },

    /** The catalog of the ticket's own workspace (the label picker offers only its labels).
     *  @param {string} idOrUuid */
    catalogOfTicket(idOrUuid) {
      const project = knownProject(idOrUuid);
      const w = workspaceOf(project);
      if (w) return store.catalogs.get(w) ?? null;
      if (!project) return null;
      return noWorkspace(project) ? NO_CATALOG() : unlisted();
    },

    /** The uuid of the ticket's own project, which its pickers ask about; reads a ticket not held yet. @param {string} idOrUuid @returns {Promise<string>} */
    async projectOf(idOrUuid) {
      const project = knownProject(idOrUuid) ?? (await store.peek(idOrUuid)).ticket?.project;
      if (!project) throw new Error("The ticket's project is not known.");
      return project;
    },

    /** Reads one ticket with everything the panel shows, into the list and the details. While a
     *  read of it is under way, one more follows for all who ask meanwhile: what they ask about
     *  may have changed after that one began. @param {string} idOrUuid @returns {Promise<any>} */
    ticket(idOrUuid) {
      const before = underWay(idOrUuid);
      if (before) {
        before.next ??= toRead(idOrUuid);
        return before.next.promise;
      }
      const read = toRead(idOrUuid);
      begin(read);
      return read.promise;
    },

    /** The key a ticket is held under, the same for its identifier and its uuid once known. */
    keyOf,

    /** Whether a read of the ticket is under way. @param {string} id */
    isReading: (id) => underWay(id) !== null,

    /** Resolves once no read of the ticket is under way, however they ended. @param {string} id */
    async readsOver(id) {
      for (let r = underWay(id); r; r = underWay(id))
        await (r.next ?? r).promise.catch(() => undefined);
    },

    /** The ticket's detail: the one held when it is fresh, else a read's, joined when one has
     *  begun since the newest refresh. @param {string} idOrUuid @returns {Promise<any>} */
    ensure(idOrUuid) {
      if (store.isFresh(idOrUuid)) return Promise.resolve(store.cached(idOrUuid));
      const read = underWay(idOrUuid);
      const joins = read && read.seq > epoch && store.staleOf(idOrUuid) !== "all";
      return joins ? read.promise : store.ticket(idOrUuid);
    },

    /** The ticket as the server has it now, its terms named, kept nowhere: for an overlay, whose
     *  read may never answer and would then hold up the ticket's next one, and for a check that
     *  only compares. @param {string} idOrUuid @returns {Promise<any>} a detail */
    async peek(idOrUuid) {
      return detailOf(named(await ask(idOrUuid), names()));
    },

    /** Whether the detail held was read since the newest refresh began, no read failed since and its row
     *  has not changed; its comments may still be stale (staleOf).
     *  @param {string} idOrUuid */
    isFresh(idOrUuid) {
      const key = keyOf(idOrUuid);
      const whole = !failures.has(key) && !commentFailures.has(key) && marks.get(key) !== "all";
      return (detailAt.get(key) ?? 0) > epoch && whole;
    },

    /** The number of the read the ticket's detail is from; 0 without one. @param {string} id */
    readOf: (id) => detailAt.get(keyOf(id)) ?? 0,

    /** The number of the read that began last. */
    newestRead: () => begun,

    /** The newest refresh: a higher number once one begins. */
    epoch() {
      return epoch;
    },

    /** The ticket's content: a higher number once a read brought a different one.
     *  @param {string} idOrUuid */
    rev(idOrUuid) {
      return revs.get(keyOf(idOrUuid)) ?? 0;
    },

    /** The last detail read, by uuid or identifier; a ticket outside the list is found too.
     *  @param {string} idOrUuid */
    cached(idOrUuid) {
      const row = store.byId(idOrUuid);
      const hit = details.get(row?.uuid ?? idOrUuid);
      if (hit) return hit;
      for (const d of details.values()) if (d.ticket?.identifier === idOrUuid) return d;
      return null;
    },

    /** What the list knows of a ticket, shaped as a detail and marked partial: the panel draws its
     *  header and title from it until the read lands. Null when the list has no such ticket. @param {string} idOrUuid */
    partial(idOrUuid) {
      const t = store.tickets.find(
        (/** @type {any} */ x) => x.identifier === idOrUuid || x.id === idOrUuid,
      );
      if (!t) return null;
      return { ticket: { ...t }, comments: [], runs: t.runs ?? [], partial: true };
    },

    /** @param {string} idOrUuid */
    byId(idOrUuid) {
      const t = store.tickets.find(
        (/** @type {any} */ x) => x.identifier === idOrUuid || x.id === idOrUuid,
      );
      return t ? store.row(t) : null;
    },

    /** A list record: the raw facts and what the runs tell. @param {any} t */
    row(t) {
      const f = facts.get(t.id);
      const d = details.get(t.id);
      const closed = isClosed(t);
      return {
        id: t.identifier,
        uuid: t.id,
        title: t.title,
        state: t.state,
        labels: t.labels ?? [],
        since: f?.since ?? null,
        runs: f?.runs ?? [],
        run: f?.run ?? null,
        runOwners: closed ? [] : (f?.runOwners ?? []),
        machine: t.claim_machine ?? null,
        runner: t.runner ?? null,
        assignee: t.assignee ?? null,
        type: t.type ?? null,
        project: t.project ?? null,
        blockers: t.blockers ?? [],
        comments: d?.comments ?? [],
        closed,
        created: t.created ?? null,
        closedDate: t.closed_date ?? null,
        frozen: Boolean(t.frozen),
      };
    },

    /** Whether the ticket waits only for its runner (rules.js). @param {any} row a record */
    waitsForRunner(row) {
      return waitsForRunner(row, (uuid) =>
        store.tickets.some((/** @type {any} */ t) => t.id === uuid && !isClosed(t)),
      );
    },

    /** Every record of the open tickets; lists (ticket/list) select from these. */
    records() {
      return store.tickets.map((/** @type {any} */ t) => store.row(t));
    },

    /** The tickets with an active run on a runner of the signed-in user, oldest `since` first. */
    myRuns() {
      const ids = store
        .records()
        .filter((/** @type {any} */ r) => onMyRunner(r, store.user))
        .sort((/** @type {any} */ a, /** @type {any} */ b) => (a.since ?? 0) - (b.since ?? 0))
        .map((/** @type {any} */ r) => r.id);
      return { count: ids.length, ids };
    },
  };
  return store;
}

/** @type {any} */
let store = null;
export function _resetForTests() {
  store = null;
}

/** Every readable workspace: its catalog names the terms of any ticket the list or the panel
 *  holds, and the filter menu offers them all (menuCatalog). Waits for the project list, which names them and is read again when it lacks
 *  one of the given projects. @param {string[]} [projects] */
async function catalogWorkspaces(projects = []) {
  await loadProjects(projects).catch(() => null);
  return [
    ...new Set(
      projectChoices()
        .map((p) => p.workspace?.uuid)
        .filter((w) => typeof w === "string"),
    ),
  ];
}

export function getStore() {
  if (!store)
    store = createStore(repository, {
      tabs: () => [selectedTicket() ?? ""].filter(Boolean),
      workspaces: () => catalogWorkspaces(),
      workspacesOf: catalogWorkspaces,
      // every copy redraws, so the menus and the picker show the catalog once it is there
      onCatalog: (workspace) => setShared("bakers.catalog", { workspace, at: Date.now() }),
    });
  return store;
}

/**
 * Whether the newest refresh, the first load included, or a ticket read has outlived
 * LOAD_TIMEOUT_MS (a closed copy's never answers): it then ends here as an offline failure, so
 * the views show it rather than wait. A clock check, read by ready() and by the window's
 * one-second tick, since the Herdr runtime has no setTimeout.
 */
export const loadExpired = () => getStore().expire();

/** Whether the store has neither answered nor failed yet. */
const unanswered = () => getStore().updated === null && getStore().error === null;

/** The store, loaded once: the first caller starts the load, the others wait for it. */
export async function ready() {
  loadExpired();
  const s = getStore();
  if (!unanswered()) return s;
  if (!s.loading) void s.load();
  await s.settled();
  return s;
}

/** Whether the store has never answered (nor failed) and no load of it is under way. */
export function needsLoad() {
  loadExpired();
  return unanswered() && !getStore().loading;
}

/** The catalog the Label and Type menus offer: the union of every workspace read; null while none
 *  is. */
export function menuCatalog() {
  const s = getStore();
  return s.catalogFor([...s.catalogs.keys()]) ?? unlisted();
}

/** The failure to show: the last refresh's, else the first failed ticket's, listed or selected. */
export const loadError = () => getStore().failure();

/** Asks for a full read (core/stale.js), also for the overlays (dialogs, menus, pickers) and what they
 *  run: a read started in their copy may end with it, unanswered, and pass for an offline server.
 *  The window task or the list reads instead (serve). */
export const requestRefresh = () => invalidate();

/** Asks for one ticket to be read again after a change to it, likewise.
 *  @param {string} id identifier or uuid */
export const requestTicket = (id) => invalidate("tickets", id);

/** Whether a refresh or an entry was asked for and nobody has begun to read it. */
export const refreshRequested = anyAsked;

/** Whether a read of the ticket was asked for and has not answered yet. @param {string} id */
export function readPending(id) {
  const s = getStore();
  const names = [id, s.keyOf(id), s.byId(id)?.id ?? s.cached(id)?.ticket?.identifier];
  return s.isReading(id) || names.some((name) => name && asked("tickets", name));
}

/** Has what was asked for read, if anything was. */
export const serve = serveIn;

/** Reads once what was asked for, all of it at the same time; only for the long-lived copies. */
export const serveRequested = serveAsked;

/** Shares My runs; the views are told only of a difference.
 *  Before the first answer nothing is known: what was shared last stays. */
export function publishMyRuns() {
  const s = getStore();
  if (s.updated === null) return;
  const { count, ids } = s.myRuns();
  share("bakers.myRuns", { count, ids, updated: s.updated });
}
