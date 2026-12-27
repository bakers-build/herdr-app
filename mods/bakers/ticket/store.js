// ticket/store: the open tickets of every readable project, in memory, shared by every copy of
// the mod (created on first use, never at module top level, AGENTS.md). The project choice
// (ticket/filter.js) filters them on the client. A refresh reads the open tickets with the
// selected one (also when closed), and the open tickets' plan comments, and derives from them
// who needs you and whose runners the active runs are on. Beside them it reads the catalogs
// (labels and ticket types) of every readable workspace, for the menus (narrowed to the chosen
// projects) and the label picker, in the background: the tickets never wait for them, a failed read is kept as its error, and onCatalog tells when
// one lands. Loads run in the long-lived copies (the list, the window task): Herdr ends a closed
// overlay's tasks, so a load started there may never answer; an overlay asks (requestRefresh).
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
import {
  activeRun,
  deriveWhy,
  isClosed,
  onMyRunner,
  runOwners,
  since,
  waitsForRunner,
} from "./rules.js";

export { LOAD_TIMEOUT_MS };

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
 * @param {any} api the loaders (listOpen, listRuns, planComments, readTicket; listCatalog when served)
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
  const listeners = new Set();
  /** @type {Map<string, any>} uuid -> detail (a ticket read) */
  const details = new Map();
  /** @type {Map<string, any>} uuid -> derived facts from the list */
  const facts = new Map();
  /** The newest refresh; an older one answering later is dropped. */
  let refreshes = 0;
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
      for (const fn of listeners) fn(store);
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
        for (const fn of listeners) fn(store);
        options.onCatalog?.(workspace);
      }),
    ).then(() => undefined);
  /** Reads the catalogs that the tickets' projects bring and no read holds yet, after those under way. */
  const readNewCatalogs = () => {
    const of = options.workspacesOf;
    if (!of) return;
    const projects = store.tickets.map((/** @type {any} */ t) => t.project).filter(Boolean);
    store.catalogRead = store.catalogRead
      .then(() => of([...new Set(/** @type {string[]} */ (projects))]))
      .then((/** @type {string[]} */ list) =>
        readCatalogs(list.filter((w) => !store.catalogs.has(w))),
      )
      .catch(() => undefined);
  };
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

    /** Reads the open tickets, then the signed-in user while it is unknown (a failed read is
     *  retried). A refresh answering after a newer one is dropped. */
    async refresh() {
      const seq = ++refreshes;
      store.loading = true;
      store.started = now();
      const open = tabs();
      const reads = Promise.all([api.listOpen(open), api.listRuns(open), api.planComments()]);
      store.catalogRead = Promise.resolve(workspaces())
        .catch(() => [])
        .then((list) => readCatalogs(list));
      try {
        const [tickets, runs, plans] = await reads;
        if (seq !== refreshes) return;
        // The runs are read apart: every consumer still sees each ticket's runs on the ticket.
        const list = tickets.map((/** @type {any} */ t) => ({ ...t, runs: runs.get(t.id) ?? [] }));
        facts.clear();
        for (const t of list) {
          const comments = plans.get(t.id) ?? [];
          const why = deriveWhy(t, comments, t.runs);
          facts.set(t.id, {
            why,
            since: since(t, comments, t.runs, why),
            run: activeRun(t.runs),
            runOwners: runOwners(t.runs),
          });
        }
        const known = names();
        store.tickets = list.map((/** @type {any} */ t) => named(t, known));
        store.error = null;
        store.updated = now();
        readNewCatalogs();
      } catch (e) {
        if (seq !== refreshes) return;
        store.error = e;
      }
      store.loading = false;
      for (const fn of listeners) fn(store);
      await readUser();
      if (seq === refreshes) over();
    },

    /** Resolves when the newest refresh is over or expires, also one begun after this call.
     *  @returns {Promise<void>} */
    settled() {
      return store.started === null ? Promise.resolve() : new Promise((ok) => waiting.push(ok));
    },

    /** Ends the newest refresh: failed when its tickets did not answer (a late answer still
     *  counts), else only its user read hangs. @param {Error} error */
    expire(error) {
      if (store.loading) store.error = error;
      store.loading = false;
      readingUser = null; // a hanging user read holds no later refresh: that one reads anew
      over();
      for (const fn of listeners) fn(store);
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
      const project = knownProject(idOrUuid) ?? (await store.ticket(idOrUuid))?.ticket?.project;
      if (!project) throw new Error("The ticket's project is not known.");
      return project;
    },

    /** Reads one ticket with everything a tab or the panel shows. @param {string} id @param {boolean} [byUuid] */
    async enrich(id, byUuid) {
      const ticket = named(await api.readTicket(id, byUuid), names());
      keepBodies(ticket, details.get(ticket?.id ?? id));
      const comments = ticket?.comments ?? [];
      const runs = ticket?.runs ?? [];
      const why = deriveWhy(ticket, comments, runs);
      const detail = { ticket, comments, runs, why, since: since(ticket, comments, runs, why) };
      details.set(ticket?.id ?? id, detail);
      return detail;
    },

    /** A fresh detail for the panel. @param {string} idOrUuid */
    async ticket(idOrUuid) {
      const row = store.byId(idOrUuid);
      return row ? store.enrich(row.uuid, true) : store.enrich(idOrUuid);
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
      const f = facts.get(t.id);
      const why = isClosed(t) ? null : (f?.why ?? null);
      return {
        ticket: { ...t },
        comments: [],
        runs: t.runs ?? [],
        why,
        since: f?.since ?? null,
        partial: true,
      };
    },

    /** @param {string} idOrUuid */
    byId(idOrUuid) {
      const t = store.tickets.find(
        (/** @type {any} */ x) => x.identifier === idOrUuid || x.id === idOrUuid,
      );
      return t ? store.row(t) : null;
    },

    /** A list record: the raw facts and the derived reason. @param {any} t */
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
        why: closed ? null : (f?.why ?? null),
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

    /** @param {(store: any) => void} fn */
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
  return store;
}

/** @type {any} */
let store = null;
/** An overlay asked for a refresh that no long-lived copy has begun yet. */
let requested = false;
export function _resetForTests() {
  store = null;
  requested = false;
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
 * Whether the newest refresh, the first load included, has outlived LOAD_TIMEOUT_MS (a closed
 * copy's never answers): it then ends here as an offline failure, so the list shows it rather
 * than wait. A clock check, read by ready() and by the Tickets list's poll, since the Herdr
 * runtime has no setTimeout.
 */
export function loadExpired() {
  const s = getStore();
  if (s.started === null || Date.now() - s.started < LOAD_TIMEOUT_MS) return false;
  s.expire(
    Object.assign(
      new Error(`bakers offline: the tickets did not load within ${LOAD_TIMEOUT_MS / 1000} s`),
      { offline: true },
    ),
  );
  return true;
}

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

/** The failure to show: the last refresh's. */
export const loadError = () => getStore().error;

/** Reads the tickets again and shares the My runs count with every copy (rail, tab bar,
 *  status). It reads anew rather than wait for a load under way, which may never answer. */
export async function refresh() {
  await getStore().refresh();
  publishMyRuns();
}

/** Asks for a refresh, for the overlays (dialogs, menus, pickers) and what they run: a read
 *  started in their copy may end with it, unanswered, and pass for an offline server. The list's
 *  poll or the window task reads instead (serveRequested). */
export function requestRefresh() {
  requested = true;
}

export const refreshRequested = () => requested;

/** Reads the tickets once if a refresh was asked for; only for the long-lived copies. */
export async function serveRequested() {
  if (!requested) return;
  requested = false;
  await refresh();
}

/** Shares My runs among the chosen projects' tickets. */
export function publishMyRuns() {
  const s = getStore();
  const { count, ids } = s.myRuns(currentProjects());
  setShared("bakers.myRuns", { count, ids, updated: s.updated });
}
