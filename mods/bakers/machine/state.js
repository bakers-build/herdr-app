// machine/state: the one answer to "which bakers machines does Herdr reach". A Herdr machine is a
// bakers machine when its machine.config.js holds that machine's machine_id (the server's
// host_key). That id is read on every connected machine and remembered by Herdr name (shared
// bakers.machineIds), so a machine keeps its identity while it is offline. Without one, the name
// decides (the bakers one, or the ssh host the mod gives the machine), but only when exactly one
// bakers machine has it, and the match is not verified. The
// overlay and the ticket read connectionOf; nothing else decides.
import { exec, home, machines, readTextFile, setShared, shared, window } from "herdr";
import { hostNames } from "./ssh.js";

export { listMachines } from "./repository.js";

/** @typedef {import("./model.js").Machine} Machine */

/**
 * The machines last read, who you are, and the last read's error. runner/store.js reads them with
 * the runners and puts them here.
 * @type {{ machines: Machine[], me: { uuid: string } | null, error: any, updated: number | null }}
 */
let known = { machines: [], me: null, error: null, updated: null };
/** Reading the counter redraws the reading view when a load or a start changed something. */
export const getMachines = () => {
  shared("bakers.runnersAt");
  return known;
};
/** @param {Partial<typeof known>} patch */
export const setMachines = (patch) => {
  known = { ...known, ...patch };
};
/** @param {string | null | undefined} uuid */
export const machineOf = (uuid) => getMachines().machines.find((m) => m.uuid === uuid) ?? null;

/**
 * @typedef {{ state: "connected" | "connecting" | "unreachable" | "no-address" | "not-set-up",
 *   herdr: string | null | undefined, verified: boolean, reason: string | null, text: string }} Connection
 *   herdr: the Herdr machine's name, null for this computer, undefined without a match
 *   reason: why it is unreachable or matches nothing; when connected, why its identity could not be
 *   read last time: the remembered one may be out of date, so nothing is started or stopped there
 */

const ID_LINE = /machine_id["']*\s*:\s*["']([^"']*)["']/;
/** Prints the machine_id alone: nothing else of the file leaves the machine. */
const READ_ID =
  'sed -n "/^[[:space:]]*\\/\\//d; s/.*machine_id[\\"\']*[[:space:]]*:[[:space:]]*[\\"\']\\([^\\"\']*\\)[\\"\'].*/\\1/p" "${BAKERS_HOME:-$HOME/.bakers}/machine.config.js"';
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Why Herdr could not run anything on a machine, by Herdr name. @type {Map<string, string>} */
let failures = new Map();
/** Whether this computer was asked for its machine_id once: before, it may be any of them. */
let asked = false;
export const identitiesAsked = () => asked;
export function _resetForTests() {
  known = { machines: [], me: null, error: null, updated: null };
  failures = new Map();
  asked = false;
}

/** This computer has no name in Herdr. @param {string | null} name */
const keyOf = (name) => name ?? "";
/** @param {string} id */
const norm = (id) => (UUID.test(id) ? id.toLowerCase() : id);

/** The remembered machine_id by Herdr name ("" is this computer). @returns {Record<string, string>} */
export const identities = () =>
  /** @type {Record<string, string>} */ (shared("bakers.machineIds") ?? {});

/** @param {string | null} name @returns {Promise<string | null>} */
async function readIdentity(name) {
  if (name === null && window()?.platform === "windows") {
    const text = await readTextFile(`${home()}/.bakers/machine.config.js`);
    return (
      (text ?? "")
        .split("\n")
        .filter((l) => !/^\s*\/\//.test(l))
        .map((l) => ID_LINE.exec(l)?.[1])
        .find(Boolean) ?? null
    );
  }
  const r = await exec("sh", ["-c", READ_ID], { on: name, timeout: 15000 });
  return r.stdout.split("\n")[0].trim() || null;
}

/** Reads the machine_id on this computer and on each machine Herdr is connected to. A machine that
 *  answers without one loses the remembered one; one that does not answer keeps it.
 *  @returns {Promise<boolean>} whether a machine began or ceased to answer, or this was the first read */
export async function readIdentities() {
  const names = machines()
    .filter((m) => m.layout === "ready")
    .map((m) => m.name);
  const changed = await readFrom(names);
  const first = !asked && names.includes(null);
  asked ||= first;
  return changed || first;
}

/** The same for one Herdr machine, right before a command runs there. @param {string | null} name */
export const readIdentityOf = (name) => readFrom([name]);

/** @param {(string | null)[]} names */
async function readFrom(names) {
  let changed = false;
  /** @type {Record<string, string | null>} */
  const read = {};
  await Promise.all(
    names.map(async (name) => {
      const key = keyOf(name);
      const was = failures.get(key);
      try {
        read[key] = await readIdentity(name);
        failures.delete(key);
      } catch (/** @type {any} */ e) {
        failures.set(key, String(e?.message ?? e));
      }
      if (failures.get(key) !== was) changed = true;
    }),
  );
  // taken now: another read may have ended meanwhile
  const before = identities();
  const after = Object.fromEntries(
    Object.entries({ ...before, ...read }).filter(([, id]) => id !== null),
  );
  if (JSON.stringify(after) !== JSON.stringify(before)) setShared("bakers.machineIds", after);
  return changed;
}

/** The bakers machines a Herdr machine may be by its name. @param {string} name @param {Machine[]} all */
function named(name, all) {
  const n = name.toLowerCase();
  const hosts = hostNames();
  return all.filter(
    (m) =>
      m.name.toLowerCase() === n ||
      m.hostKey.toLowerCase() === n ||
      hosts[m.uuid.toLowerCase()] === n,
  );
}

/** The bakers machine a Herdr machine is. @param {string | null} name @param {Machine[]} all
 *  @param {Record<string, string>} ids @returns {{ uuid: string | null, verified: boolean }} */
function matchOf(name, all, ids) {
  const id = ids[keyOf(name)];
  if (id) {
    const hit = all.find((m) => m.hostKey && norm(m.hostKey) === norm(id));
    return { uuid: hit?.uuid ?? null, verified: Boolean(hit) };
  }
  const found = name === null ? [] : named(name, all);
  return { uuid: found.length === 1 ? found[0].uuid : null, verified: false };
}

/** Why a Herdr machine is no bakers machine. @param {string | null} name @param {Machine[]} all
 *  @param {Record<string, string>} ids */
function whyUnmatched(name, all, ids) {
  const shown = name ?? "this computer";
  if (ids[keyOf(name)]) return `${shown} (its machine_id is not among your bakers machines)`;
  if (name === null) return `${shown} (its machine_id could not be read)`;
  const n = named(name, all).length;
  return `${shown} (${n ? `${n} bakers machines have` : "no bakers machine has"} this name)`;
}

/** How Herdr reaches a machine; null for one the user does not see. @param {string | null | undefined} uuid */
export function connectionTo(uuid) {
  const m = machineOf(uuid);
  return m ? connectionOf(m, known.machines, identities()) : null;
}

/** Whether Herdr has the machine of this name in bakers, whatever Herdr calls it. @param {string} name */
export const herdrHas = (name) =>
  machines().some((h) => h.name === name) ||
  known.machines.some((m) => m.name === name && connectionTo(m.uuid)?.herdr !== undefined);

const RANK = { ready: 0, loading: 1, unavailable: 2 };

/**
 * How Herdr reaches a bakers machine.
 * @param {Machine} machine @param {Machine[]} all every bakers machine: a name must fit only one
 * @param {Record<string, string>} ids the remembered identities (identities())
 * @returns {Connection}
 */
export function connectionOf(machine, all, ids) {
  const seen = machines().map((h) => ({ ...h, ...matchOf(h.name, all, ids) }));
  const mine = seen.filter((h) => h.uuid === machine.uuid);
  // an identity is worth more than a name that happens to fit
  const verified = mine.filter((h) => h.verified);
  const hit = (verified.length ? verified : mine).sort(
    (a, b) => RANK[a.layout] - RANK[b.layout],
  )[0];
  if (!hit) {
    if (machine.address === null || machine.address === "")
      return none("no-address", null, "No SSH address");
    const lost = seen.filter((h) => h.uuid === null).map((h) => whyUnmatched(h.name, all, ids));
    return none(
      "not-set-up",
      lost.length ? `Not matched: ${lost.join(", ")}` : null,
      "Not set up in Herdr",
    );
  }
  const base = { herdr: hit.name, verified: hit.verified, reason: null };
  if (hit.layout === "ready")
    return {
      ...base,
      state: "connected",
      reason: failures.get(keyOf(hit.name)) ?? null,
      text: connected(hit, machine),
    };
  if (hit.layout === "loading") return { ...base, state: "connecting", text: "Connecting" };
  const reason = failures.get(keyOf(hit.name)) ?? "Herdr cannot reach it";
  return { ...base, state: "unreachable", reason, text: `Not reachable: ${reason}` };
}

/** @param {"no-address" | "not-set-up"} state @param {string | null} reason @param {string} text @returns {Connection} */
const none = (state, reason, text) => ({ state, herdr: undefined, verified: false, reason, text });

/** @param {{ name: string | null, verified: boolean }} hit @param {Machine} machine */
function connected(hit, machine) {
  if (hit.name === null) return "Connected, this computer";
  if (!hit.verified) return "Connected, matched by name only";
  return hit.name === machine.name ? "Connected" : `Connected as ${hit.name}`;
}
