// project/detail: what the open project reads beyond the list: the project itself, its environments, its
// epics and its figures in the chosen period. The reads are apart, so each lands and fails on its own.
// What an earlier read gave stays during a reload and beside its error. The middle and the tab Properties
// draw the same reads.
import { front } from "../core/front.js";
import { signal } from "../core/signal.js";
import { asDetail } from "./model.js";
import { listEnvironments, listEpics, readFigures, readProject } from "./repository.js";
import { LOAD_TIMEOUT_MS, offline, selectedProject } from "./state.js";

/** @typedef {{ data: any, error: any, loading: boolean }} Part */
/** @typedef {Part & { started: number, seq: number }} Read seq: its newest read; an older answer is dropped */
/** @typedef {{ project: Read, environments: Read, figures: Read, epics: Read }} Entry */

/** @returns {Read} */
const unread = () => ({ data: null, error: null, loading: false, started: 0, seq: 0 });

const NOTHING = {
  project: unread(),
  environments: unread(),
  figures: unread(),
  epics: unread(),
};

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
  /** The period of the figures, of every project. */
  period = "month";

  /** @param {string} uuid @returns {Entry} */
  entry(uuid) {
    const known = this.entries.get(uuid);
    if (known) return known;
    const entry = {
      project: unread(),
      environments: unread(),
      figures: unread(),
      epics: unread(),
    };
    this.entries.set(uuid, entry);
    return entry;
  }

  /** Reads the project and what belongs to it anew. @param {string} uuid
   *  @param {() => void} [landed] called as each part lands */
  async load(uuid, landed = () => {}) {
    const entry = this.entry(uuid);
    await Promise.all([
      run(entry.project, async () => asDetail(await readProject(uuid))).then(landed),
      run(entry.environments, () => listEnvironments(uuid)).then(landed),
      run(entry.epics, () => listEpics(uuid)).then(landed),
      this.loadFigures(uuid).then(landed),
    ]);
  }

  /** Reads the project's figures in the period. @param {string} uuid */
  loadFigures(uuid) {
    const { period } = this;
    return run(this.entry(uuid).figures, async () => ({
      period,
      of: await readFigures(uuid, period),
    }));
  }

  /** Ends the reads open for LOAD_TIMEOUT_MS as offline (a late answer still counts); whether it
   *  ended one. @param {number} [now] */
  expire(now = Date.now()) {
    let ended = false;
    for (const entry of this.entries.values())
      for (const [what, part] of Object.entries(entry)) {
        if (!part.loading || now - part.started < LOAD_TIMEOUT_MS) continue;
        part.loading = false;
        part.error = offline(what);
        ended = true;
      }
    return ended;
  }

  /** The figures are those of the period: null before they were read, `of` null when the reader may
   *  not see them. @param {string} uuid
   *  @returns {{ project: Part, environments: Part, figures: Part, epics: Part }} */
  get(uuid) {
    const { project, environments, figures, epics } = this.entries.get(uuid) ?? NOTHING;
    const now = shown(figures);
    return {
      project: shown(project),
      environments: shown(environments),
      figures: now.data?.period === this.period ? now : { ...now, data: null },
      epics: shown(epics),
    };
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

/** Reads the project and what belongs to it anew; the views follow. @param {string} uuid */
export function loadProject(uuid) {
  const read = getDetails().load(uuid, signal);
  signal(); // its parts say Loading…
  return read;
}

/** What a Refresh reads here: the project in front. Any other is read when it is opened. The Refresh does
 *  not wait for it: its parts tell their own failures. @type {import("../core/stale.js").Reads} */
export const reads = {
  id: "project",
  types: ["projects"],
  onScreen: () => front() === "project" && selectedProject() !== null,
  stale() {},
  async read({ full }) {
    const uuid = selectedProject();
    if (full && uuid) void loadProject(uuid);
  },
  drop() {},
  behind: () => [],
  async one() {},
  failed() {},
};

/** The period the figures are of: a key of PERIODS (presenter/overview.js). */
export const chosenPeriod = () => getDetails().period;

/** Shows the figures of another period. @param {string} uuid @param {string} period */
export async function choosePeriod(uuid, period) {
  const details = getDetails();
  details.period = period;
  const read = details.loadFigures(uuid);
  signal();
  await read;
  signal();
}
