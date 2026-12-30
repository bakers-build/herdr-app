// project/state: the readable projects, read through JSON:API (bb_project), as the Projects tab
// and the Projects filter of the Tickets list offer them, grouped under their workspace. Which of
// them the filter has chosen: shared bakers.projects, project uuids only, none = every project;
// ticket/filter.js ANDs the choice with its other parts. Which one the Projects tab and the panel
// are on: shared bakers.project (a uuid) and bakers.projectAt (when it was last opened).
import { layout, notify, setShared, shared } from "herdr";
import { showDetail } from "../core/front.js";
import { findNode } from "../core/herdr.js";
import { share } from "../core/signal.js";
import { listProjects } from "./repository.js";
import { asProject } from "./model.js";

/** @typedef {import("./model.js").Project} Project */
/** @typedef {import("./model.js").Workspace} Workspace */

/** The workspace of projects whose workspace is unknown. */
const OTHER = { uuid: "none", name: "Other", slug: null };

/** The CLI's own timeout (core/cli.js): a read still open after it has failed. */
export const LOAD_TIMEOUT_MS = 30000;

/** @type {Project[]} */
let choices = [];
/** @type {any} */
let lastError = null;
/** @type {Promise<Project[]> | null} */
let listing = null;
let listingStarted = 0;
/** The listings begun, and the newest of them that answered: an older one answering later is
 *  dropped. */
let listings = 0;
let answered = 0;
/** @type {number | null} when the newest listing began; null once it is over */
let waiting = null;
/** @type {Set<string>} projects a listing did not hold when asked for: not listed again for them */
const absent = new Set();

export function _resetForTests() {
  choices = [];
  lastError = null;
  listing = null;
  listingStarted = 0;
  listings = 0;
  answered = 0;
  waiting = null;
  absent.clear();
}

export const projectChoices = () => choices;
/** Why the projects could not be listed; null after a listing that answered. */
export const projectError = () => lastError;

/**
 * Orders names without regard to case. Compares lowercased names itself: Herdr's QuickJS ignores
 * localeCompare's locale and options.
 * @param {string} a @param {string} b
 */
const byName = (a, b) => {
  const x = a.toLowerCase();
  const y = b.toLowerCase();
  return x < y ? -1 : x > y ? 1 : a < b ? -1 : a > b ? 1 : 0;
};

/**
 * The choices under their workspace: workspaces by name, Other (projects without one) last,
 * and the projects of each by name.
 * @returns {{ workspace: Workspace, projects: Project[] }[]}
 */
export function workspaceGroups() {
  /** @type {Map<string, { workspace: Workspace, projects: Project[] }>} */
  const by = new Map();
  for (const p of choices) {
    const w = p.workspace ?? OTHER;
    const g = by.get(w.uuid) ?? { workspace: w, projects: [] };
    g.projects.push(p);
    by.set(w.uuid, g);
  }
  const groups = [...by.values()];
  for (const g of groups) g.projects.sort((a, b) => byName(a.name, b.name));
  return groups.sort((a, b) =>
    a.workspace === OTHER
      ? 1
      : b.workspace === OTHER
        ? -1
        : byName(a.workspace.name, b.workspace.name),
  );
}

/** The workspace uuid of a project among the choices; null when unknown or it has none.
 *  @param {string | null | undefined} project */
export const workspaceOf = (project) =>
  choices.find((p) => p.uuid === project)?.workspace?.uuid ?? null;

/**
 * Lists the readable projects into projectChoices(), once per copy of the mod. A failed list
 * keeps its error and is read again on the next call, as is one still open after LOAD_TIMEOUT_MS.
 * One that answers drops the chosen projects that are no longer readable; an empty one drops none.
 */
export function loadChoices() {
  if (!listing || Date.now() - listingStarted >= LOAD_TIMEOUT_MS) {
    const seq = ++listings;
    const own = listProjects().then(
      (all) => {
        if (seq < answered) return choices;
        answered = seq;
        if (seq === listings) {
          lastError = null;
          waiting = null;
        }
        choices = all.map(asProject);
        if (choices.length) pruneProjects(choices.map((p) => p.uuid));
        return choices;
      },
      (e) => {
        if (seq === listings) {
          lastError = e;
          listing = null;
          waiting = null;
        }
        throw e;
      },
    );
    listing = own;
    listingStarted = Date.now();
    waiting = listingStarted;
  }
  return listing;
}

/** Lists the projects anew, whatever was read before; a failed listing keeps the old ones.
 *  @returns {Promise<Project[]>} */
export function reloadChoices() {
  listing = null;
  return loadChoices();
}

/** The failure of a read that has not answered in time. @param {string} what */
export const offline = (what) =>
  Object.assign(
    new Error(`bakers offline: the ${what} did not load within ${LOAD_TIMEOUT_MS / 1000} s`),
    { offline: true },
  );

/**
 * Whether a listing has answered, and why the newest one failed. One still open after
 * LOAD_TIMEOUT_MS has failed (a late answer still counts): a clock check, since Herdr's runtime
 * has no setTimeout.
 * @returns {{ loaded: boolean, error: any }}
 */
export function listState() {
  if (waiting !== null && Date.now() - waiting >= LOAD_TIMEOUT_MS) {
    waiting = null;
    listing = null;
    lastError = offline("projects");
  }
  return { loaded: answered > 0, error: lastError };
}

/** A listed project; null when it is not known. @param {string | null | undefined} uuid
 *  @returns {Project | null} */
export const projectOf = (uuid) => choices.find((p) => p.uuid === uuid) ?? null;

/** The project the Projects tab and the panel are on. @returns {string | null} */
export const selectedProject = () =>
  /** @type {string | null} */ (shared("bakers.project")) ?? null;

/** @param {string} uuid */
export const selectProject = (uuid) => setShared("bakers.project", uuid);

/** Whether the layout has a place for an open project: one installed by an older version does not.
 *  A layout Herdr has not told yet counts as having it. */
function placeReady() {
  const root = layout();
  return !root || findNode(root, "detail-project") !== null;
}

/** Selects a project and shows it in the middle, reading it anew. @param {string} uuid */
export function openProject(uuid) {
  selectProject(uuid);
  if (!placeReady()) {
    notify({ title: "Run the bakers installer again to show projects", level: "warning" });
    return;
  }
  setShared("bakers.projectAt", Date.now());
  showDetail("project");
}

/**
 * loadChoices(), listed again when a given project is not among them: one created since. A
 * project the new list does not hold either is not looked for again.
 * @param {string[]} uuids
 */
export async function loadProjects(uuids) {
  const known = await loadChoices();
  const missing = uuids.filter((u) => !absent.has(u) && !known.some((p) => p.uuid === u));
  if (!missing.length) return known;
  listing = null;
  const all = await loadChoices();
  for (const u of missing) if (!all.some((p) => p.uuid === u)) absent.add(u);
  return all;
}

/** The chosen projects' uuids; none means every readable project. @returns {string[]} */
export function currentProjects() {
  const v = shared("bakers.projects");
  return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
}

/** @param {string[]} uuids the projects to choose; none chooses every project */
export const setProjects = (uuids) => share("bakers.projects", [...new Set(uuids)]);

/** Chooses a project, or unchooses it when chosen. @param {string} uuid */
export function toggleProject(uuid) {
  const chosen = currentProjects();
  setProjects(chosen.includes(uuid) ? chosen.filter((p) => p !== uuid) : [...chosen, uuid]);
}

/** Drops chosen projects that are no longer readable, once the readable ones are known.
 *  @param {string[]} known the readable projects' uuids */
function pruneProjects(known) {
  const chosen = currentProjects();
  const kept = chosen.filter((p) => known.includes(p));
  if (kept.length !== chosen.length) setProjects(kept);
}
