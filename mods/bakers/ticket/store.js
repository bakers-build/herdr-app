// ticket/store: the open tickets of every readable project, in memory, shared by every copy of
// the mod (created on first use, never at module top level, AGENTS.md). The project choice
// (ticket/filter.js) filters them on the client. A refresh reads the open tickets with the
// selected one (also when closed), and their runs, and derives from them since when each runs and
// whose runners the active runs are on. Beside them it reads the catalogs
// (labels and ticket types) of every readable workspace, for the menus (narrowed to the chosen
// projects) and the label picker, in the background: the tickets never wait for them, a failed read is kept as its error, and onCatalog tells when
// one lands. After a change one ticket is read on its own (ticket), into the list and the details.
// Every list and ticket read takes a number when it begins; for each ticket the one that began
// last wins, whatever order they answer in. A ticket has one read under way at a time.
// A ticket's activity is kept with the content (rev) it was read for; the panel, which alone shows
// it, asks for it (readActivity).
// Loads run in the long-lived copies (the list, the panel, the window task): Herdr ends a closed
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
import { currentProjects } from "./filter.js";
import * as repository from "./repository.js";
import { named } from "./model.js";
import { classify } from "../core/errors.js";
import { toMs } from "../core/format.js";
import { lasting, share, signal } from "../core/signal.js";
import { activeRun, isClosed, onMyRunner, runOwners, since, waitsForRunner } from "./rules.js";

export { LOAD_TIMEOUT_MS };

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

/**
 * A ticket's activity: the entries (null when never read), whether the server serves them, the
 * ticket's rev they belong to and whether the last read failed. beside: it is read beside the
 * ticket's own first read, whose rev it then takes.
 * @typedef {{ list: any[] | null, served: boolean, rev: number, failed: boolean, beside: boolean,
 *   seq: number }} Activity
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
export function unionOf(list) {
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
 * @param {any} api the loaders (listOpen, listRuns, readTicket; listCatalog when served)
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
  /** @type {Map<string, Activity>} identifier -> its activity as last answered */
  const activities = new Map();
  /** @type {Set<Read>} the ticket reads under way */
  const reading = new Set();
  /** @type {Map<string, { at: number, error: any }>} uuid (or identifier while unknown) -> why its last read failed */
  const failures = new Map();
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
        run: activeRun(t.runs),
        runOwners: runOwners(t.runs),
      });
  };

  /** Puts a ticket read into the list: a new one joins, a closed one is held only while it is
   *  selected, as a refresh holds it. @param {any} ticket */
  const place = (ticket) => {
    const { comments: _comments, description: _description, ...row } = ticket;
    if (isClosed(row) && !tabs().includes(row.identifier))
      list(store.tickets.filter((/** @type {any} */ t) => t.id !== row.id));
    else if (store.tickets.some((/** @type {any} */ t) => t.id === row.id))
      list(store.tickets.map((/** @type {any} */ t) => (t.id === row.id ? row : t)));
    else list([...store.tickets, row]);
  };

  /** Takes a ticket's answer into the details and the list, each unless it holds a later read's.
   *  @param {any} answer @param {number} seq the read's number */
  const land = (answer, seq) => {
    const ticket = named(answer, names());
    const uuid = ticket.id;
    if (seq > Math.max(rowAt.get(uuid) ?? 0, listed)) {
      rowAt.set(uuid, seq);
      place(ticket);
    }
    const before = details.get(uuid);
    if (seq < (detailAt.get(uuid) ?? 0)) return before;
    keepBodies(ticket, before);
    const detail = detailOf(ticket);
    details.set(uuid, detail);
    detailAt.set(uuid, seq);
    if (JSON.stringify(detail) !== JSON.stringify(before))
      revs.set(uuid, (revs.get(uuid) ?? 0) + 1);
    for (const key of [uuid, ticket.identifier])
      if ((failures.get(key)?.at ?? seq) <= seq) failures.delete(key);
    if (!store.catalogs.has(workspaceOf(ticket.project))) readNewCatalogs([ticket]);
    signal();
    return detail;
  };

  /** Asks the server for one ticket. @param {string} id */
  const ask = async (id) => {
    const row = store.byId(id);
    return row ? api.readTicket(row.uuid, true) : api.readTicket(id);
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
    read.seq = ++begun;
    read.started = now();
    reading.add(read);
    ask(read.id)
      // An answer past the deadline still counts where no later read has answered.
      .then((answer) => land(answer, read.seq))
      .then(
        (detail) => end(read) && read.ok(detail),
        (error) => failRead(read, error),
      );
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

    /** Reads the open tickets and the selected one's detail, then the signed-in user while it is
     *  unknown (a failed read is retried). A refresh answering after a newer one is dropped; a
     *  ticket whose own read began after it keeps what that read brought. */
    async refresh() {
      const seq = ++begun;
      epoch = seq;
      store.loading = true;
      store.started = now();
      const open = tabs();
      const reads = Promise.all([api.listOpen(open), api.listRuns(open)]);
      // The list does not wait for it; its failure is told by failure().
      for (const id of open) store.ticket(id).catch(() => undefined);
      signal();
      store.catalogRead = Promise.resolve(workspaces())
        .catch(() => [])
        .then((list) => readCatalogs(list));
      try {
        const [tickets, runs] = await reads;
        if (seq !== epoch) return;
        const known = names();
        const later = (/** @type {any} */ t) => (rowAt.get(t.id) ?? 0) > seq;
        listed = seq;
        list([
          // The runs are read apart: every consumer still sees each ticket's runs on the ticket.
          ...tickets
            .filter((/** @type {any} */ t) => !later(t))
            .map((/** @type {any} */ t) => named({ ...t, runs: runs.get(t.id) ?? [] }, known)),
          ...store.tickets.filter(later),
        ]);
        for (const [key, f] of failures) if (f.at < seq) failures.delete(key);
        store.error = null;
        store.updated = now();
        readNewCatalogs(store.tickets);
      } catch (e) {
        if (seq !== epoch) return;
        store.error = e;
      }
      store.loading = false;
      signal();
      await readUser();
      if (seq === epoch) over();
    },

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
        if (store.loading) store.error = noAnswer("the tickets");
        store.loading = false;
        readingUser = null; // a hanging user read holds no later refresh: that one reads anew
        over();
        signal();
      }
      for (const r of reads) failRead(r, noAnswer(nameOf(r.id)));
      return refresh || reads.length > 0;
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
      return store.error ?? [...failures].find(([key]) => shown(key))?.[1].error ?? null;
    },

    /** Why the ticket's last read failed; null once it was read or refreshed.
     *  @param {string} id */
    failureOf(id) {
      return (failures.get(keyOf(id)) ?? failures.get(id))?.error ?? null;
    },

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

    /** The uuid of the ticket's own project, which its pickers ask about whatever projects are
     *  chosen; reads a ticket not held yet. @param {string} idOrUuid @returns {Promise<string>} */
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
      return read && read.seq > epoch ? read.promise : store.ticket(idOrUuid);
    },

    /** The ticket as the server has it now, its terms named, kept nowhere: for an overlay, whose
     *  read may never answer and would then hold up the ticket's next one, and for a check that
     *  only compares. @param {string} idOrUuid @returns {Promise<any>} a detail */
    async peek(idOrUuid) {
      return detailOf(named(await ask(idOrUuid), names()));
    },

    /** Whether the detail held was read since the newest refresh began, and no read failed since.
     *  @param {string} idOrUuid */
    isFresh(idOrUuid) {
      const key = keyOf(idOrUuid);
      return (detailAt.get(key) ?? 0) > epoch && !failures.has(key);
    },

    /** The newest refresh: a higher number once one begins. */
    epoch() {
      return epoch;
    },

    /** The ticket's content: a higher number once a read brought a different one.
     *  @param {string} idOrUuid */
    rev(idOrUuid) {
      return revs.get(keyOf(idOrUuid)) ?? 0;
    },

    /** The ticket's activity as last read, or null. @param {string} id identifier
     *  @returns {Activity | null} */
    activity: (id) => activities.get(id) ?? null,

    /** An activity to read for the ticket as it is now (readActivity). @param {string} id
     *  @param {boolean} beside @returns {Activity} */
    newActivity: (id, beside) => ({
      list: null,
      served: true,
      rev: store.rev(id),
      failed: false,
      beside,
      seq: 0,
    }),

    /** Reads the activity and keeps it, unless a later read has answered; a failed read keeps the
     *  entries known. @param {string} id identifier @param {Activity} own */
    async readActivity(id, own) {
      own.seq = ++begun;
      try {
        own.list = await api.listActivity(id);
      } catch (e) {
        own.failed = true;
        own.list = activities.get(id)?.list ?? null;
        own.served = own.list !== null || classify(e)?.kind !== "api";
      }
      if ((activities.get(id)?.seq ?? 0) > own.seq) return;
      activities.set(id, own);
      signal();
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

    /** The tickets with an active run on a runner of the signed-in user, oldest `since` first:
     *  the chosen projects', every project's when none is chosen. @param {string[]} [projects] */
    myRuns(projects = []) {
      const ids = store
        .records()
        .filter(
          (/** @type {any} */ r) =>
            onMyRunner(r, store.user) && (!projects.length || projects.includes(r.project)),
        )
        .sort((/** @type {any} */ a, /** @type {any} */ b) => (a.since ?? 0) - (b.since ?? 0))
        .map((/** @type {any} */ r) => r.id);
      return { count: ids.length, ids };
    },
  };
  return store;
}

/** @type {any} */
let store = null;
/** An overlay asked for a refresh that no long-lived copy has begun yet. */
let requested = false;
/** @type {Set<string>} the tickets asked for likewise */
const asked = new Set();
export function _resetForTests() {
  store = null;
  requested = false;
  asked.clear();
}

/** Every readable workspace: its catalog names the terms of any ticket the list or the panel
 *  holds (also one outside the chosen projects), and the menus narrow to the chosen ones
 *  (menuCatalog). Waits for the project list, which names them and is read again when it lacks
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

/** The catalog the Label and Type menus offer: the union of the chosen projects' workspaces,
 *  of every workspace read when none is chosen; null while none is read.
 *  @param {string[]} projects the chosen projects */
export function menuCatalog(projects) {
  const s = getStore();
  const list = projects.length
    ? [...new Set(projects.map(workspaceOf).filter((w) => w !== null))]
    : [...s.catalogs.keys()];
  const none = projects.length > 0 && !list.length && projects.every(noWorkspace);
  return none ? NO_CATALOG() : (s.catalogFor(list) ?? unlisted());
}

/** The failure to show: the last refresh's, else the first failed ticket's, listed or selected. */
export const loadError = () => getStore().failure();

/** Reads the tickets again and shares the My runs count with every copy (rail, tab bar,
 *  status). It reads anew rather than wait for a load under way, which may never answer. */
export async function refresh() {
  await getStore().refresh();
  publishMyRuns();
}

/** Asks for a refresh, for the overlays (dialogs, menus, pickers) and what they run: a read
 *  started in their copy may end with it, unanswered, and pass for an offline server. The window
 *  task or the list reads instead (serve). */
export function requestRefresh() {
  requested = true;
  signal();
}

/** Asks for one ticket to be read again after a change to it, likewise.
 *  @param {string} id identifier or uuid */
export function requestTicket(id) {
  asked.add(id);
  signal();
}

/** Whether a refresh or a ticket was asked for and nobody has begun to read it. */
export const refreshRequested = () => requested || asked.size > 0;

/** Whether a read of the ticket was asked for and has not answered yet. @param {string} id */
export function readPending(id) {
  const s = getStore();
  return s.isReading(id) || [...asked].some((other) => s.keyOf(other) === s.keyOf(id));
}

/** Has what was asked for read, if anything was. @param {import("gpui-kit").Context} cx */
export function serve(cx) {
  if (refreshRequested()) lasting(cx, () => void serveRequested());
}

/** Reads once what was asked for, all of it at the same time; only for the long-lived copies. */
export async function serveRequested() {
  const all = requested;
  const ids = [...asked];
  requested = false;
  asked.clear();
  const s = getStore();
  const reads = [];
  if (all) reads.push(refresh());
  // The refresh has just begun to read the selected ticket: asked for too, it is not read twice.
  for (const id of ids)
    reads.push(
      (all ? s.ensure(id) : s.ticket(id)).then(
        publishMyRuns,
        publishMyRuns, // the failure is the store's to tell (loadError)
      ),
    );
  await Promise.all(reads);
}

/** Shares My runs among the chosen projects' tickets; the views are told only of a difference.
 *  Before the first answer nothing is known: what was shared last stays. */
export function publishMyRuns() {
  const s = getStore();
  if (s.updated === null) return;
  const { count, ids } = s.myRuns(currentProjects());
  share("bakers.myRuns", { count, ids, updated: s.updated });
}
