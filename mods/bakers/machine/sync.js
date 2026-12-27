// machine/sync: keeps Herdr's machines like the bakers machines. The window task looks every second
// (tick) and syncs after each good load: it reads the private network and Herdr's list, works out
// the changes (machine/plan.js) and carries them out through `hc machine`. Every answer goes to
// machine/state.js, which the overlay, the ticket and the filter read. An overlay's tasks end when
// it closes, so its actions only ask (connectAgain, signIn) and the window task does the work.
import {
  appHome,
  checking,
  machines as herdrMachines,
  readTextFile,
  run,
  setShared,
  settings,
  shared,
  window,
  writeTextFile,
} from "herdr";
import { herdrName, ownerUuid, parseAddress } from "./address.js";
import { signInArgs } from "./commands.js";
import { addEntry, listEntries, removeEntry, renameEntry, wordsOf } from "./entries.js";
import { knownHosts, knownHostsText, readNetwork } from "./network.js";
import { changes, isThisComputer, wayTo } from "./plan.js";
import { listLogins } from "./repository.js";
import {
  connectionTo,
  getMachines,
  identities,
  machineOf,
  readIdentityOf,
  rememberedCores,
  setMachines,
  touch,
} from "./state.js";

/** @typedef {import("./model.js").Machine} Machine */
/** @typedef {import("./entries.js").Entry} Entry */
/** @typedef {import("./entries.js").Refusal} Refusal */

/** A window that changes entries keeps others from it so long; longer means it is gone. */
const LEASE_MS = 90_000;
/** After the sign-in was opened, tailscale is asked so long and so often whether it is done. */
const FOLLOW_MS = 600_000;
const FOLLOW_EVERY_MS = 3000;
/** How often the reason of an entry that is down is read again. */
const LOOK_EVERY_MS = 10_000;
const NAME_TRIES = 5;

const LEASE = "bakers.machineSync";
const ASKED_AT = "bakers.networkAskedAt";
const WSL = "Herdr with its core in WSL is not connected automatically";

/** This window, among those that share the lease. */
const WINDOW = `${Date.now()}-${Math.random()}`;

let busy = false;
/** The load (its time) the last sync was for. @type {number | null} */
let synced = null;
/** How many loads running told of no machine at all, up to the load `load`. */
let empty = { load: /** @type {number | null} */ (null), count: 0 };
let followed = 0;
/** When the entries were last read, and Herdr's machines then. */
let looked = { at: 0, machines: "" };
/** The machines to connect again, asked for and not begun. @type {Set<string>} */
const again = new Set();
/** The machines whose core said that it is this computer's. @type {Set<string>} */
const mine = new Set();

export function _resetForTests() {
  busy = false;
  synced = null;
  empty = { load: null, count: 0 };
  followed = 0;
  looked = { at: 0, machines: "" };
  again.clear();
  mine.clear();
}

const file = () => `${appHome().replace(/[\\/]+$/, "")}/bakers-known-hosts`;
/** @param {Partial<ReturnType<typeof getMachines>>} patch */
const publish = (patch) => {
  setMachines(patch);
  touch();
};
/** @param {string} uuid @param {string | null} reason null: none any more */
function setProblem(uuid, reason) {
  const problems = new Map(getMachines().problems);
  if (reason === null) problems.delete(uuid);
  else problems.set(uuid, reason);
  publish({ problems });
}
/** @param {string} uuid @param {boolean} on */
function setAdding(uuid, on) {
  const adding = new Set(getMachines().adding);
  if (on) adding.add(uuid);
  else adding.delete(uuid);
  publish({ adding });
}

/** Runs `work` while no other window changes entries; false when one does. @param {() => Promise<void>} work */
async function alone(work) {
  const held = /** @type {{ by: string, at: number } | null | undefined} */ (shared(LEASE));
  if (held && held.by !== WINDOW && Date.now() - held.at < LEASE_MS) return false;
  setShared(LEASE, { by: WINDOW, at: Date.now() });
  try {
    await work();
  } finally {
    if (/** @type {any} */ (shared(LEASE))?.by === WINDOW) setShared(LEASE, null);
  }
  return true;
}

/** Reads Herdr's list and this computer's network; entries: null when Herdr's list did not answer. */
async function readAll() {
  const logins = await listLogins().catch(() => getMachines().logins);
  const [network, entries] = await Promise.all([
    readNetwork(logins?.map((l) => l.login) ?? null),
    listEntries().catch(() => null),
  ]);
  looked = { at: Date.now(), machines: JSON.stringify(herdrMachines()) };
  publish({ logins, network, ...(entries ? { entries } : {}) });
  return { network, entries };
}

/** Reads the entries again; the old ones stay when Herdr does not answer. */
async function readEntries() {
  const entries = await listEntries().catch(() => null);
  if (entries && JSON.stringify(entries) !== JSON.stringify(getMachines().entries))
    publish({ entries });
}

/**
 * Writes the host keys `next` makes of the file's, over nothing another window wrote meanwhile.
 * @param {(known: Map<string, string[]>) => Map<string, string[]>} next called again for a second try
 */
async function writeKeys(next) {
  for (let last = false; ; last = true) {
    const text = await readTextFile(file());
    const wanted = knownHostsText(next(knownHosts(text)));
    if (wanted === (text ?? "")) return;
    try {
      await writeTextFile(file(), wanted, text);
      return;
    } catch (/** @type {any} */ e) {
      if (last) throw new Error(`Its host key could not be saved: ${e?.message ?? e}`);
    }
  }
}

/** Forgets the identity remembered for a Herdr name that now means another entry or none.
 *  @param {string} name */
function forget(name) {
  const { [name]: gone, ...rest } = identities();
  if (gone !== undefined) setShared("bakers.machineIds", rest);
}

/** @param {string} name */
async function drop(name) {
  await removeEntry(name);
  forget(name);
}

/** The names Herdr has, for finding a free one. */
const usedNames = () =>
  new Set([
    ...getMachines().entries.map((e) => e.name.toLowerCase()),
    ...herdrMachines().map((m) => (m.name ?? "").toLowerCase()),
  ]);

/**
 * Adds a machine under a free name, the next one while herdr-core calls it taken.
 * @param {Machine} m @param {string} via @param {Set<string>} used the names in use, also by adds
 *   under way
 * @returns {Promise<{ name: string, refusal: Refusal | null }>}
 */
async function addUnderFreeName(m, via, used) {
  for (let n = 1; ; n++) {
    const name = herdrName(m.name, (x) => used.has(x));
    used.add(name);
    const r = await addEntry(name, via);
    if (r.ok) return { name, refusal: null };
    if (r.kind !== "name_taken" || n === NAME_TRIES) return { name, refusal: r };
  }
}

/**
 * The core is already added as another entry: that entry is the machine from now on, unless it is
 * known to be another one (a copy of it).
 * @param {Machine} m @param {Refusal} refusal @returns {Promise<string | null>} why not
 */
async function link(m, refusal) {
  const e = (await listEntries()).find((x) => x.name === refusal.as);
  if (!e?.id) return refusal.message;
  const owner = ownerUuid(e);
  if (owner === m.uuid) return null; // another window was faster
  const id = identities()[e.name]?.toLowerCase();
  const cores = rememberedCores();
  const others = getMachines().machines.filter((x) => x.uuid !== m.uuid);
  const another =
    owner !== null ||
    others.some(
      (x) => (id && x.hostKey.toLowerCase() === id) || cores[String(e.id)]?.uuid === x.uuid,
    );
  if (another) return refusal.message;
  setShared("bakers.machineCores", { ...cores, [e.id]: { uuid: m.uuid, address: m.address } });
  return null;
}

/** What a refused add means for the machine. @param {Machine} m @param {Refusal} refusal
 *  @returns {Promise<string | null>} the reason it is not connected; null when there is none */
async function settle(m, refusal) {
  if (/is this core/.test(refusal.message)) {
    mine.add(m.uuid);
    publish({ self: m.uuid });
    return null;
  }
  if (refusal.as) return link(m, refusal);
  return wordsOf(refusal, parseAddress(m.address), null);
}

/**
 * Connects a machine; with an entry of the mod, that one goes only once the new one, or the core's
 * answer that it is the same, shows that the machine answers.
 * @param {Machine} m @param {string} via @param {Entry | null} old @param {Set<string>} used
 * @returns {Promise<string | null>} the reason it is not connected; null when there is none
 */
async function connect(m, via, old, used) {
  const { name, refusal } = await addUnderFreeName(m, via, used);
  if (!old) return refusal && settle(m, refusal);
  if (!refusal) {
    await drop(old.name);
    await renameEntry(name, old.name);
    forget(name);
    return null;
  }
  if (refusal.as !== old.name) return settle(m, refusal);
  await drop(old.name);
  const r = await addEntry(old.name, via);
  return r.ok ? null : settle(m, r);
}

/** connect, shown as "Connecting" meanwhile and its reason afterwards. @param {Machine} m
 *  @param {string} via @param {Entry | null} old @param {Set<string>} used */
async function connectShown(m, via, old, used) {
  setAdding(m.uuid, true);
  const reason = await connect(m, via, old, used).catch((e) => String(e?.message ?? e));
  setAdding(m.uuid, false);
  setProblem(m.uuid, reason);
}

/** One sync of Herdr's machines; nothing while one runs. */
export async function sync() {
  if (busy || checking()) return;
  busy = true;
  try {
    await pass();
  } finally {
    busy = false;
  }
}

/** Whether the machines last read may be acted on: one answer without any is not believed. */
function believable() {
  const { machines, me, updated } = getMachines();
  if (updated === null || !me) return false;
  if (empty.load !== updated)
    empty = { load: updated, count: machines.length ? 0 : empty.count + 1 };
  return machines.length > 0 || empty.count > 1;
}

async function pass() {
  synced = getMachines().updated;
  const ok = believable();
  if (window()?.platform === "windows" && settings().wsl) {
    const all = getMachines().machines.filter((m) => m.address);
    publish({ problems: new Map(all.map((m) => [m.uuid, WSL])) });
    return;
  }
  const { network, entries } = await readAll();
  if (!entries || !ok) return;
  const { machines } = getMachines();
  const ids = identities();
  /** @param {Map<string, string[]>} known */
  const plan = (known) =>
    changes({
      machines,
      entries,
      ids,
      cores: rememberedCores(),
      network,
      known,
      knownHosts: file(),
    });
  const wanted = plan(knownHosts(await readTextFile(file())));
  const self = machines.find((m) => mine.has(m.uuid) || isThisComputer(m, ids, network));
  publish({ problems: wanted.problems, self: self?.uuid ?? null });
  const add = wanted.add.filter((m) => !mine.has(m.uuid));
  await alone(async () => {
    for (const name of wanted.remove) await drop(name).catch(() => null); // the next sync tries again
    const todo = [...add.map((machine) => ({ machine, entry: null })), ...wanted.replace];
    try {
      await writeKeys((known) => plan(known).keys);
    } catch (/** @type {any} */ e) {
      for (const { machine } of todo) setProblem(machine.uuid, e.message);
      return;
    }
    const used = usedNames();
    await Promise.all(
      todo.map(({ machine, entry }) => {
        const way = wayTo(machine, network, [], file());
        return "via" in way ? connectShown(machine, way.via, entry, used) : null;
      }),
    );
    if (todo.length || wanted.remove.length) await readEntries();
  });
}

/** The Herdr machine a bakers machine is by an entry added by hand; null for the mod's or none.
 *  @param {string} uuid */
function byHand(uuid) {
  const name = connectionTo(uuid)?.herdr;
  if (!name) return null;
  const e = getMachines().entries.find((x) => x.name === name);
  return e && ownerUuid(e) !== null ? null : name;
}

/**
 * Connect again, asked for by the user. An entry added by hand signs in through its own command in
 * a tab; else the window task takes the host keys reported now and tries (reconnect).
 * @param {string} uuid
 */
export function connectAgain(uuid) {
  const name = byHand(uuid);
  if (name) {
    run("tab.new", { name: `Connect ${name}`, argv: ["hc", "machine", "login", name] });
    return;
  }
  again.add(uuid);
  setAdding(uuid, true);
}

/** @param {string} uuid */
async function reconnect(uuid) {
  const { network, entries } = await readAll();
  const m = machineOf(uuid);
  if (!m || !entries) return;
  // the user's word that a changed host key is right: the known ones do not count
  const way = wayTo(m, network, [], file());
  if ("reason" in way) return setProblem(uuid, way.reason);
  try {
    await writeKeys((known) => new Map(known).set(uuid, way.keys));
  } catch (/** @type {any} */ e) {
    return setProblem(uuid, e.message);
  }
  const old = entries.find((e) => ownerUuid(e) === uuid) ?? null;
  await connectShown(m, way.via, old, usedNames());
  await readEntries();
}

/** Serves what connectAgain asked for; it waits while another window changes entries. */
async function serveAgain() {
  busy = true;
  try {
    await alone(async () => {
      for (const uuid of [...again]) {
        again.delete(uuid);
        await reconnect(uuid).finally(() => setAdding(uuid, false));
      }
    });
  } finally {
    busy = false;
  }
}

/** Opens the sign-in to the private network in a tab. @param {string | null} workspace whose
 *  network, when the user's workspaces have several */
export function signIn(workspace) {
  run("tab.new", { name: "Private network", argv: signInArgs(getMachines().logins, workspace) });
  setShared(ASKED_AT, Date.now());
}

/** After a sign-in was opened, asks tailscale until it is done. @param {number} now
 *  @returns {Promise<boolean>} whether this computer joined just now */
async function followSignIn(now) {
  const { network: was, logins } = getMachines();
  const asked = Number(shared(ASKED_AT) ?? 0);
  if (was?.state === "joined" || now - asked > FOLLOW_MS || now - followed < FOLLOW_EVERY_MS)
    return false;
  followed = now;
  const network = await readNetwork(logins?.map((l) => l.login) ?? null);
  if (JSON.stringify(network) !== JSON.stringify(was)) publish({ network });
  return network.state === "joined";
}

/** Reads the entries again when Herdr's machines changed, and while one is down; the identity of a
 *  machine that just connected with it. @param {number} now */
async function look(now) {
  if (!looked.at) return; // the first sync reads them
  const list = herdrMachines();
  const key = JSON.stringify(list);
  const changed = key !== looked.machines;
  const down = list.some((m) => m.layout !== "ready");
  if (!changed && !(down && now - looked.at >= LOOK_EVERY_MS)) return;
  /** @type {{ name: string | null, layout: string }[]} */
  const before = JSON.parse(looked.machines || "[]");
  looked = { at: now, machines: key };
  const fresh = list.filter(
    (m) => m.layout === "ready" && !before.some((b) => b.name === m.name && b.layout === "ready"),
  );
  await Promise.all([readEntries(), ...fresh.map((m) => readIdentityOf(m.name))]);
}

/** The window task, every second. @param {number} [now] */
export async function tick(now = Date.now()) {
  if (busy || checking()) return;
  const { updated } = getMachines();
  if (updated !== null && updated !== synced) return sync();
  if (again.size) return serveAgain();
  if (await followSignIn(now)) return sync();
  await look(now);
}
