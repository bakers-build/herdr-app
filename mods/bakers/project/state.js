// project/state: the readable projects, read through JSON:API (bb_project), as the Projects
// filter of the Tickets list offers them, grouped under their workspace, and which of them are
// chosen: shared bakers.projects, project uuids only, none = every project. ticket/filter.js
// ANDs the choice with its other parts.
import { setShared, shared } from "herdr";
import { baseUrl, listProjects } from "./repository.js";
import { asProject } from "./model.js";

/** @typedef {import("./model.js").Project} Project */
/** @typedef {import("./model.js").Workspace} Workspace */

/** The workspace of projects whose workspace is unknown. */
export const OTHER = { uuid: "none", name: "Other" };

/** The CLI's own timeout (core/cli.js): a read still open after it has failed. */
export const LOAD_TIMEOUT_MS = 30000;

/** @type {Project[]} */
let choices = [];
/** @type {any} */
let lastError = null;
/** Why the last refresh failed; the choices before it stay. @type {any} */
let refreshError = null;
/** Whether a listing has answered. */
let listed = false;
let requested = false;
let changes = 0;
/** @type {Promise<Project[]> | null} */
let listing = null;
let listingStarted = 0;
/** @type {Set<string>} projects a listing did not hold when asked for: not listed again for them */
const absent = new Set();

export function _resetForTests() {
  choices = [];
  lastError = null;
  refreshError = null;
  listed = false;
  requested = false;
  changes = 0;
  listing = null;
  listingStarted = 0;
  absent.clear();
}

export const projectChoices = () => choices;
/** The bakers server's web address, once known. */
export const serverUrl = () => baseUrl();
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
    const own = listProjects().then(
      (all) => {
        if (listing === own) lastError = null;
        return take(all);
      },
      (e) => {
        if (listing === own) {
          lastError = e;
          listing = null;
        }
        throw e;
      },
    );
    listing = own;
    listingStarted = Date.now();
  }
  return listing;
}

/** Keeps a listing that answered; a changed one redraws what shows it (sectionState).
 *  @param {any[]} all */
function take(all) {
  const before = JSON.stringify(choices);
  const first = !listed;
  choices = all.map(asProject);
  listed = true;
  refreshError = null;
  if (choices.length) pruneProjects(choices.map((p) => p.uuid));
  if (first || JSON.stringify(choices) !== before) setShared("bakers.projectsAt", ++changes);
  return choices;
}

/** Lists the projects again, for the window task: names change and projects are added. A failed
 *  listing keeps the choices and its error. */
export async function refreshChoices() {
  if (!listed) {
    await loadChoices().catch(() => null);
    return;
  }
  try {
    take(await listProjects());
  } catch (e) {
    refreshError = e;
    setShared("bakers.projectsAt", ++changes);
  }
}

/** Asks for a refresh; the window task reads it. */
export function requestChoices() {
  requested = true;
}

export async function serveChoices() {
  if (!requested) return;
  requested = false;
  await refreshChoices();
}

/** What the overlay's list says besides its rows. */
export function sectionState() {
  shared("bakers.projectsAt");
  return { loaded: listed, error: lastError ?? refreshError };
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
export const setProjects = (uuids) => setShared("bakers.projects", [...new Set(uuids)]);

/** Chooses a project, or unchooses it when chosen. @param {string} uuid */
export function toggleProject(uuid) {
  const chosen = currentProjects();
  setProjects(chosen.includes(uuid) ? chosen.filter((p) => p !== uuid) : [...chosen, uuid]);
}

/** Drops chosen projects that are no longer readable, once the readable ones are known.
 *  @param {string[]} known the readable projects' uuids */
export function pruneProjects(known) {
  const chosen = currentProjects();
  const kept = chosen.filter((p) => known.includes(p));
  if (kept.length !== chosen.length) setProjects(kept);
}
