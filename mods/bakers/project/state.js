// project/state: the readable projects, read through JSON:API (bb_project), as the tree and the forms
// offer them. Which one is open: shared bakers.project (a uuid) and bakers.projectAt (when it was
// last opened).
import { layout, notify, setShared, shared } from "herdr";
import { showDetail } from "../core/front.js";
import { findNode } from "../core/herdr.js";
import { noteOpen } from "../core/opened.js";
import { listProjects } from "./repository.js";
import { asProject } from "./model.js";

// which are pinned, for the other modules
export { pinnedOnly, pins, setPinnedOnly } from "./pins.js";

/** @typedef {import("./model.js").Project} Project */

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

/** The workspace uuid of a project among the choices; null when unknown or it has none.
 *  @param {string | null | undefined} project */
export const workspaceOf = (project) =>
  choices.find((p) => p.uuid === project)?.workspace?.uuid ?? null;

/**
 * Lists the readable projects into projectChoices(), once per copy of the mod. A failed list
 * keeps its error and is read again on the next call, as is one still open after LOAD_TIMEOUT_MS.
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

/** The open project. @returns {string | null} */
export const selectedProject = () =>
  /** @type {string | null} */ (shared("bakers.project")) ?? null;

/** @param {string | null} uuid */
export const selectProject = (uuid) => setShared("bakers.project", uuid);

/** Whether the layout has a place for an open project: one installed by an older version does not.
 *  A layout Herdr has not told yet counts as having it. */
function placeReady() {
  const root = layout();
  return !root || findNode(root, "detail-project") !== null;
}

/** Selects a project and shows it in the middle, reading it anew. @param {string} uuid
 *  @param {{ as?: import("../core/opened.js").As }} [opts] its tab */
export function openProject(uuid, { as } = {}) {
  const place = placeReady();
  if (place) noteOpen("project", uuid, as);
  selectProject(uuid);
  if (!place) {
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
