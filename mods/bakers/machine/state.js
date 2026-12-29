// machine/state: the one answer to "which bakers machines does Herdr reach". A Herdr machine is a
// bakers machine when its machine.config.js holds that machine's machine_id (the server's
// host_key). That id is read on every connected machine and remembered by Herdr name (shared
// bakers.machineIds), so a machine keeps its identity while it is offline. Without one, the
// machine's uuid in an entry the mod added decides (machine/address.js), then the core a hand-added
// entry was found to be (shared bakers.machineCores), then the name, but only when exactly one
// bakers machine has it. Only the machine_id verifies a match. The overlay, the ticket and the
// filter read connectionOf; nothing else decides. machine/sync.js connects the machines and says
// here why one is not.
import { exec, home, machines, readTextFile, setShared, shared, window } from "herdr";
import { herdrName, ownerUuid, parseAddress } from "./address.js";
import { wordsOf } from "./entries.js";

export { ownerUuid, parseAddress } from "./address.js";
export { listLogins, listMachines } from "./repository.js";

/** @typedef {import("./model.js").Machine} Machine */

/**
 * The machines last read, who you are, and the last read's error (runner/store.js reads them with
 * the runners and puts them here); and what the sync knows: Herdr's entries, this computer in the
 * private network, the workspaces' login servers (null: not readable), why a machine is not
 * connected, the machines being added, and which one this computer is.
 * @type {{ machines: Machine[], me: { uuid: string } | null, error: any, updated: number | null,
 *   entries: import("./entries.js").Entry[], network: import("./network.js").Network | null,
 *   logins: { uuid: string, name: string, login: string }[] | null,
 *   problems: Map<string, string>, adding: Set<string>, self: string | null }}
 */
let known = nothing();
/** @returns {typeof known} */
function nothing() {
  return {
    machines: [],
    me: null,
    error: null,
    updated: null,
    entries: [],
    network: null,
    logins: null,
    problems: new Map(),
    adding: new Set(),
    self: null,
  };
}
/** Reading the counter redraws the reading view when a load or a start changed something. */
export const getMachines = () => {
  shared("bakers.runnersAt");
  return known;
};
/** @param {Partial<typeof known>} patch */
export const setMachines = (patch) => {
  known = { ...known, ...patch };
};
/** Redraws every copy: something here or in runner/store.js changed. */
export const touch = () =>
  setShared("bakers.runnersAt", Number(shared("bakers.runnersAt") ?? 0) + 1);
/** @param {string | null | undefined} uuid */
export const machineOf = (uuid) => getMachines().machines.find((m) => m.uuid === uuid) ?? null;

/**
 * @typedef {{ state: "connected" | "connecting" | "unreachable" | "no-address" | "not-set-up",
 *   herdr: string | null | undefined, verified: boolean, reason: string | null, text: string }} Connection
 *   herdr: the Herdr machine's name, null for this computer, undefined without a match
 *   reason: why it is unreachable or matches nothing; when connected, why its identity could not be
 *   read last time: the remembered one may be out of date, so nothing is started or stopped there
 */

/** In the machine choice: the tickets without a runner. */
export const NO_MACHINE = "none";

const ID_LINE = /machine_id["']*\s*:\s*["']([^"']*)["']/;
/** Prints the machine_id alone: nothing else of the file leaves the machine. */
const READ_ID =
  'sed -n "/^[[:space:]]*\\/\\//d; s/.*machine_id[\\"\']*[[:space:]]*:[[:space:]]*[\\"\']\\([^\\"\']*\\)[\\"\'].*/\\1/p" "${BAKERS_HOME:-$HOME/.bakers}/machine.config.js"';
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Why Herdr could not run anything on a machine, by Herdr name. @type {Map<string, string>} */
let failures = new Map();
export function _resetForTests() {
  known = nothing();
  failures = new Map();
}

/** This computer has no name in Herdr. @param {string | null} name */
const keyOf = (name) => name ?? "";
/** @param {string} id */
const norm = (id) => (UUID.test(id) ? id.toLowerCase() : id);

/** The remembered machine_id by Herdr name ("" is this computer). @returns {Record<string, string>} */
export const identities = () =>
  /** @type {Record<string, string>} */ (shared("bakers.machineIds") ?? {});

/** The bakers machine a hand-added entry's core was found to be, by core id.
 *  @returns {import("./plan.js").Cores} */
export const rememberedCores = () =>
  /** @type {import("./plan.js").Cores} */ (shared("bakers.machineCores") ?? {});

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
 *  @returns {Promise<boolean>} whether a machine began or ceased to answer */
export const readIdentities = () =>
  readFrom(
    machines()
      .filter((m) => m.layout === "ready")
      .map((m) => m.name),
  );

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
  return all.filter((m) => m.name.toLowerCase() === n || m.hostKey.toLowerCase() === n);
}

/** The chosen machines' uuids, NO_MACHINE among them for the tickets without a runner; none means
 *  every ticket. @returns {string[]} */
export function chosenMachines() {
  const v = shared("bakers.machines");
  return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
}

/** @param {string[]} ids the machines to choose; none chooses every ticket */
export const setMachineChoice = (ids) => setShared("bakers.machines", [...new Set(ids)]);

/** Chooses a machine, or unchooses it when chosen. @param {string} id */
export function toggleMachine(id) {
  const chosen = chosenMachines();
  setMachineChoice(chosen.includes(id) ? chosen.filter((m) => m !== id) : [...chosen, id]);
}

/** Drops chosen machines that are gone; a list without any drops none.
 *  @param {string[]} uuids the machines there are */
export function pruneMachines(uuids) {
  const chosen = chosenMachines();
  const kept = chosen.filter((id) => id === NO_MACHINE || uuids.includes(id));
  if (uuids.length && kept.length !== chosen.length) setMachineChoice(kept);
}

/** @param {string | null} name */
const entryOf = (name) => known.entries.find((e) => e.name === name) ?? null;

/**
 * The bakers machine a Herdr machine is, and by what: its machine_id, the uuid in the mod's entry,
 * its remembered core, or only its name.
 * @param {string | null} name @param {Machine[]} all @param {Record<string, string>} ids
 * @returns {{ uuid: string | null, verified: boolean, by: "id" | "entry" | "name" }}
 */
function matchOf(name, all, ids) {
  const id = ids[keyOf(name)];
  const hit = id ? all.find((m) => m.hostKey && norm(m.hostKey) === norm(id)) : null;
  if (hit) return { uuid: hit.uuid, verified: true, by: "id" };
  const e = entryOf(name);
  const owner = e && ownerUuid(e);
  const core = e?.id ? rememberedCores()[e.id] : null;
  const entered =
    name === null
      ? all.find((m) => m.uuid === known.self)
      : all.find(
          (m) =>
            (owner && m.uuid === owner) || (core?.uuid === m.uuid && core.address === m.address),
        );
  if (entered) return { uuid: entered.uuid, verified: false, by: "entry" };
  const found = id || name === null ? [] : named(name, all);
  return { uuid: found.length === 1 ? found[0].uuid : null, verified: false, by: "name" };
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

const WORTH = { id: 0, entry: 1, name: 2 };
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
  const hit = mine.sort((a, b) => WORTH[a.by] - WORTH[b.by] || RANK[a.layout] - RANK[b.layout])[0];
  if (!hit) {
    if (machine.address === null || machine.address === "")
      return none("no-address", null, "No SSH address");
    if (known.adding.has(machine.uuid)) return none("connecting", null, "Connecting");
    const problem = known.problems.get(machine.uuid);
    if (problem) return none("not-set-up", problem, `Not connected: ${problem}`);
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
  if (hit.layout === "loading" || known.adding.has(machine.uuid))
    return { ...base, state: "connecting", text: "Connecting" };
  const reason = whyDown(hit.name, machine);
  return { ...base, state: "unreachable", reason, text: `Not reachable: ${reason}` };
}

/** Why a machine is down: for the mod's own entry what the private network or the last try said, else
 *  what herdr-core or the last command there said. @param {string | null} name @param {Machine} machine */
function whyDown(name, machine) {
  const e = entryOf(name);
  const own = Boolean(e && ownerUuid(e) === machine.uuid);
  const problem = own ? known.problems.get(machine.uuid) : null;
  if (problem) return problem;
  if (e && (e.why || /^needs_/.test(e.state ?? "")))
    return wordsOf(
      { kind: e.state, message: e.why, target: e.target },
      own ? parseAddress(machine.address) : null,
      name,
    );
  return failures.get(keyOf(name)) ?? "Herdr cannot reach it";
}

/** @param {"no-address" | "not-set-up" | "connecting"} state @param {string | null} reason @param {string} text @returns {Connection} */
const none = (state, reason, text) => ({ state, herdr: undefined, verified: false, reason, text });

/** @param {{ name: string | null, by: string }} hit @param {Machine} machine */
function connected(hit, machine) {
  if (hit.name === null) return "Connected, this computer";
  if (hit.by === "name") return "Connected, matched by name only";
  const same = hit.name === machine.name || hit.name === herdrName(machine.name, () => false);
  return same ? "Connected" : `Connected as ${hit.name}`;
}
