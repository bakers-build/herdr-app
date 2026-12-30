// project/detail: what the open project reads beyond the list: the project itself and its
// environments. The two reads are apart, so each lands and fails on its own. What an earlier read
// gave stays during a reload and beside its error. The middle and the tab Properties draw the same reads.
import { perform } from "../core/actions.js";
import { all } from "../core/registry.js";
import { signal } from "../core/signal.js";
import { asDetail } from "./model.js";
import { listEnvironments, readProject } from "./repository.js";
import { LOAD_TIMEOUT_MS, offline } from "./state.js";

/** @typedef {{ data: any, error: any, loading: boolean }} Part */
/** @typedef {Part & { started: number, seq: number }} Read seq: its newest read; an older answer is dropped */
/** @typedef {{ project: Read, environments: Read }} Entry */

/** @returns {Read} */
const unread = () => ({ data: null, error: null, loading: false, started: 0, seq: 0 });

/** @param {Read} r @returns {Part} */
const shown = ({ data, error, loading }) => ({ data, error, loading });

/** Runs one read into its part. @param {Read} part @param {() => Promise<any>} read */
async function run(part, read) {
  const seq = ++part.seq;
  part.loading = true;
  part.started = Date.now();
  try {
    const data = await read();
    if (seq !== part.seq) return;
    part.data = data;
    part.error = null;
  } catch (e) {
    if (seq !== part.seq) return;
    part.error = e;
  }
  part.loading = false;
}

export class ProjectDetails {
  /** @type {Map<string, Entry>} by project */
  entries = new Map();

  /** Reads the project and its environments anew. @param {string} uuid
   *  @param {() => void} [landed] called as each part lands */
  async load(uuid, landed = () => {}) {
    const entry = this.entries.get(uuid) ?? { project: unread(), environments: unread() };
    this.entries.set(uuid, entry);
    await Promise.all([
      run(entry.project, async () => asDetail(await readProject(uuid))).then(landed),
      run(entry.environments, () => listEnvironments(uuid)).then(landed),
    ]);
  }

  /** Ends the reads open for LOAD_TIMEOUT_MS as offline (a late answer still counts); whether it
   *  ended one. @param {number} [now] */
  expire(now = Date.now()) {
    let ended = false;
    for (const entry of this.entries.values())
      for (const [part, what] of /** @type {[Read, string][]} */ ([
        [entry.project, "project"],
        [entry.environments, "environments"],
      ])) {
        if (!part.loading || now - part.started < LOAD_TIMEOUT_MS) continue;
        part.loading = false;
        part.error = offline(what);
        ended = true;
      }
    return ended;
  }

  /** @param {string} uuid @returns {{ project: Part, environments: Part }} */
  get(uuid) {
    const { project, environments } = this.entries.get(uuid) ?? {
      project: unread(),
      environments: unread(),
    };
    return { project: shown(project), environments: shown(environments) };
  }
}

/** @type {ProjectDetails | null} */
let details = null;
export function _resetForTests() {
  details = null;
}
/** What was read of the projects opened in this window. */
export function getDetails() {
  details ??= new ProjectDetails();
  return details;
}

/** Reads the project and its environments anew; the views follow. @param {string} uuid */
export function loadProject(uuid) {
  const read = getDetails().load(uuid, signal);
  signal(); // its parts say Loading…
  return read;
}

/** The lists other modules add to a project. */
export const contributed = () => all("manage.related").filter((r) => r.of === "projects");

/** Reads the project and what the other modules show of it again. @param {string} uuid */
export async function refreshProject(uuid) {
  for (const r of contributed()) if (r.retry) void perform(r.retry);
  await loadProject(uuid);
}
