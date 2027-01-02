// runner/store: the runners and machines in memory, shared by every copy of the mod, and the queue
// of starts and stops. Herdr ends a closed overlay's tasks, so the project, the ticket and the
// palette only ask (requestLoad, enqueue) and draw what is here; the window tasks load
// (serveRequested, load) and run the jobs (serveJobs). A start or stop has succeeded when the
// runner's state says so, never because the command returned. Every change moves shared
// bakers.runnersAt, so every copy redraws.
import { exec, notify, setShared } from "herdr";
import { classify } from "../core/errors.js";
import { onlyOwner, UNKNOWN_USER } from "../machine/model.js";
import {
  connectionTo,
  getMachines,
  listMachines,
  machineOf,
  readIdentities,
  readIdentityOf,
  setMachines,
} from "../machine/state.js";
import { runnerCall } from "./commands.js";
import { openableProject } from "./presenter/project.js";
import { currentUser, listRunners, readRunner } from "./repository.js";

/** @typedef {import("./model.js").Runner} Runner */
/** @typedef {"start" | "stop"} Kind */
/**
 * @typedef {{ kind: Kind, state: "running" | "failed", error: string | null, toast: boolean,
 *   busy: number | null, called: number | null, said: string | null, next: number,
 *   crashed: boolean }} Job
 *   busy: since when a call or read of it is under way; called: when bakers took the command, said:
 *   its words then; next: when to read the runner's state again; crashed: the runner went silent
 *   during a stop
 */

const LOAD_TIMEOUT_MS = 30_000;
/** How long a started runner may take to come online. */
const ONLINE_MS = 30_000;
const POLL_MS = 2000;
/** After this a runner still online may have been restarted: Stop works again. */
const STOP_AGAIN_MS = 600_000;
/** Longer than the command's own timeout: its copy is gone and never answers. */
const BUSY_MS = 150_000;

/** @type {Runner[]} */
let runners = [];
let requested = false;
/** The newest load; an older one answering later is dropped. */
let loads = 0;
/** @type {number | null} when the newest load began; null once it answered or expired */
let started = null;
/** @type {Map<string, Job>} by runner */
let jobs = new Map();
let touched = 0;

export function _resetForTests() {
  runners = [];
  requested = false;
  loads = 0;
  started = null;
  jobs = new Map();
  touched = 0;
}

/** Redraws every copy. */
const touch = () => setShared("bakers.runnersAt", ++touched);

/** @param {string | null | undefined} uuid */
const runnerOf = (uuid) => runners.find((r) => r.uuid === uuid) ?? null;
/** @param {string} uuid */
function jobOf(uuid) {
  const j = jobs.get(uuid);
  return j ? { kind: j.kind, state: j.state, error: j.error } : null;
}

/** Whether a stop has run so long that a new stop, or a start, may be asked for. @param {string} uuid */
export function stopOverdue(uuid) {
  const j = jobs.get(uuid);
  return (
    j?.kind === "stop" &&
    j.state === "running" &&
    j.called !== null &&
    Date.now() - j.called >= STOP_AGAIN_MS
  );
}

export const getRunners = () => ({
  ...getMachines(),
  runners,
  runner: runnerOf,
  machine: machineOf,
  connection: connectionTo,
  job: jobOf,
});

/** Reads the runners, the machines, who you are and the machines' identities. A failed read keeps
 *  the rows; a load answering after a newer one is dropped. */
export async function load() {
  const seq = ++loads;
  started = Date.now();
  // beside the rows: a machine that answers slowly must not hold them up
  const ids = readIdentities().then((changed) => {
    if (changed) touch();
  });
  try {
    const [r, m, u] = await Promise.all([
      listRunners(),
      listMachines(),
      getMachines().me ?? currentUser(),
    ]);
    if (seq !== loads) return;
    runners = r;
    setMachines({ machines: m, me: u, error: null, updated: Date.now() });
    // gone from bakers: nothing is left to wait for
    for (const uuid of jobs.keys()) if (!runnerOf(uuid)) jobs.delete(uuid);
    // a failure is over once the runner is where it should be; a crash, once the runner is back
    for (const [uuid, j] of jobs)
      if (j.state === "failed" && runnerOf(uuid)?.online === (j.kind === "start" || j.crashed))
        jobs.delete(uuid);
  } catch (e) {
    if (seq !== loads) return;
    setMachines({ error: e });
  }
  started = null;
  touch();
  await ids;
}

/** Asks for a load; the window task reads it (serveRequested). */
export function requestLoad() {
  requested = true;
}

/** What a Refresh reads here: the runners and the machines, by the window task. It does not wait for them:
 *  their failure is theirs to tell. @type {import("../core/stale.js").Reads} */
export const reads = {
  id: "runner",
  types: ["runners"],
  onScreen: () => true,
  stale() {},
  async read({ full }) {
    if (full) requestLoad();
  },
  drop() {},
  behind: () => [],
  async one() {},
  failed() {},
};

/** The window task: loads when asked, and ends a load that has not answered for 30 s. */
export async function serveRequested() {
  if (started !== null && Date.now() - started >= LOAD_TIMEOUT_MS) {
    started = null;
    setMachines({
      error: Object.assign(new Error("bakers offline: the runners did not load within 30 s"), {
        offline: true,
      }),
    });
    touch();
  }
  if (!requested) return;
  requested = false;
  await load();
}

/** Why the runner cannot be started or stopped from here; null when it can. @param {string} uuid @param {Kind} kind */
function whyNot(uuid, kind) {
  const r = runnerOf(uuid);
  const { me, error } = getMachines();
  if (!r)
    return error
      ? `The runners could not be read: ${classify(error)?.message}`
      : "This runner is not known";
  if (!me) return UNKNOWN_USER;
  if (r.owner?.uuid !== me.uuid) return `${onlyOwner(r)} can ${kind} it`;
  if (!r.folder) return "Its folder is not known";
  const m = machineOf(r.machine);
  const c = connectionTo(r.machine);
  if (!m || !c) return "Its machine is not known";
  if (c.state !== "connected") return `${m.name}: ${c.text}`;
  if (c.reason) return `${m.name}: which machine this is could not be read: ${c.reason}`;
  if (!c.verified) return `Herdr is not signed in to ${m.name} as the user its runners run as`;
  return null;
}
/** @param {string} uuid */
export const whyNoStart = (uuid) => whyNot(uuid, "start");
/** @param {string} uuid */
export const whyNoStop = (uuid) => whyNot(uuid, "stop");

/** Asks for a start or stop; nothing while one of the runner is under way, unless it is overdue.
 *  @param {Kind} kind @param {string} uuid @param {{ toast?: boolean }} [o] toast: say the result */
export function enqueue(kind, uuid, o = {}) {
  if (jobs.get(uuid)?.state === "running" && !stopOverdue(uuid)) return;
  jobs.set(uuid, {
    kind,
    state: "running",
    error: null,
    toast: Boolean(o.toast),
    busy: null,
    called: null,
    said: null,
    next: 0,
    crashed: false,
  });
  touch();
}

/** @param {string} uuid @param {Job} job @param {string | null} failure */
function finish(uuid, job, failure) {
  if (jobs.get(uuid) !== job || job.state !== "running") return;
  if (failure === null) jobs.delete(uuid);
  else Object.assign(job, { state: "failed", error: failure });
  if (job.toast) {
    const runner = runnerOf(uuid);
    const label = runner?.label ?? "The runner";
    const project = openableProject(runner);
    const done = job.kind === "start" ? "is online" : "is offline";
    notify({
      title: failure === null ? `${label} ${done}` : `${label} did not ${job.kind}`,
      ...(failure === null ? {} : { body: failure }),
      level: failure === null ? "success" : "error",
      ...(project ? { action: { name: `bakers.project:${project}` } } : {}),
    });
  }
  requestLoad();
  touch();
}

/** What an interactive bash without a terminal says on its own. */
const NOISE = /cannot set terminal process group|no job control in this shell/;
/** Said beside the result, whatever it is. */
const ASIDE = /^(warning|note):/;
/** How the CLI begins the line that says what went wrong. */
const FAILURE = /^(failed to|could not) /;

/** What bakers said about the result: its failure line, else its last line. It prints failures to
 *  stdout and warnings to stderr, so both count. @param {{ code: number, stdout: string, stderr: string }} out */
function wordsOf(out) {
  const lines = (out.code === 0 ? [out.stderr, out.stdout] : [out.stdout, out.stderr])
    .flatMap((text) => text.split("\n"))
    .map((l) => l.trim())
    .filter((l) => l && !NOISE.test(l));
  const said = lines.filter((l) => !ASIDE.test(l));
  return { said: said.filter((l) => FAILURE.test(l)).at(-1) ?? said.at(-1), aside: lines.at(-1) };
}

/** Runs the command. @param {string} uuid @param {Job} job */
async function callBakers(uuid, job) {
  // checked again: since the click the machine may have gone, or its name may lead to another one
  let why = whyNot(uuid, job.kind);
  if (!why) {
    await readIdentityOf(connectionTo(runnerOf(uuid)?.machine)?.herdr ?? null);
    why = whyNot(uuid, job.kind);
  }
  const r = runnerOf(uuid);
  if (why || !r) return finish(uuid, job, why ?? "This runner is not known");
  const c = runnerCall(r, job.kind, connectionTo(r.machine)?.herdr ?? null);
  let out;
  try {
    out = await exec(c.cmd, c.args, c.options);
  } catch (/** @type {any} */ e) {
    return finish(uuid, job, String(e?.message ?? e));
  }
  // `runner stop` may fail and still exit 0: only its words tell
  const stopped = job.kind === "start" || /stopped runner/.test(`${out.stdout}\n${out.stderr}`);
  const { said, aside } = wordsOf(out);
  if (out.code !== 0 || !stopped)
    return finish(uuid, job, said ?? aside ?? `bakers ended with ${out.code} and said nothing`);
  job.said = said ?? null;
  job.called = Date.now();
}

/** Reads the runner's state after the command. @param {string} uuid @param {Job} job */
async function watch(uuid, job) {
  job.next = Date.now() + POLL_MS;
  try {
    const fresh = await readRunner(uuid);
    if (jobs.get(uuid) !== job || job.state !== "running") return;
    runners = runners.map((r) => (r.uuid === uuid ? fresh : r));
    // A stop ends with the server's word: a heartbeat only lapses, the runner may still work.
    if (job.kind === "start" ? fresh.online : fresh.status === "offline")
      return finish(uuid, job, null);
    // It crashed while stopping: neither heartbeat nor lease is alive, nobody will say offline.
    if (job.kind === "stop" && fresh.silent) {
      job.crashed = true;
      return finish(uuid, job, "It stopped reporting before it was offline");
    }
  } catch {
    // the next read may answer; a runner that is gone leaves with the next load
  }
  if (job.kind === "start" && Date.now() - (job.called ?? 0) >= ONLINE_MS)
    finish(
      uuid,
      job,
      `It did not come online within 30 s${job.said ? `. bakers said: ${job.said}` : ""}`,
    );
}

/** The window task: one step of every job; a slow one does not hold up the others. */
export async function serveJobs() {
  const now = Date.now();
  await Promise.all(
    [...jobs].map(async ([uuid, job]) => {
      if (job.state !== "running") return;
      if (job.busy !== null) {
        if (now - job.busy >= BUSY_MS) finish(uuid, job, "bakers did not answer");
        return;
      }
      if (job.called !== null && now < job.next) return;
      job.busy = now;
      try {
        await (job.called === null ? callBakers(uuid, job) : watch(uuid, job));
      } finally {
        job.busy = null;
      }
    }),
  );
}
