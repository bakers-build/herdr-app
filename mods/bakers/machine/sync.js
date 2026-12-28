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
import { knownHosts, knownHostsText, readNetwork, sshHasHostsCommand } from "./network.js";
import { CHANGED, changes, isThisComputer, wayTo } from "./plan.js";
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

/** A window that changes entries keeps others from it so long; longer means it is gone, or that an
 *  answer it waits for never comes. */
const LEASE_MS = 90_000;
/** How long a sync waits for the login servers: fetch itself never gives up. */
const LOGINS_MS = 10_000;
/** After the sign-in was opened, tailscale is asked so long and so often whether it is done. */
const FOLLOW_MS = 600_000;
const FOLLOW_EVERY_MS = 3000;
/** How often the reason of an entry that is down is read again. */
const LOOK_EVERY_MS = 10_000;
/** A machine that refused the sign-in is dialled again after this: herdr-core waits as long. */
const REFUSED_MS = 600_000;
const NAME_TRIES = 5;

const LEASE = "bakers.machineSync";
const ASKED_AT = "bakers.networkAskedAt";
const WSL = "Herdr with its core in WSL is not connected automatically";

/** This window, among those that share the lease. */
const WINDOW = `${Date.now()}-${Math.random()}`;

/** Since when a turn (a sync or a connect again) is under way; null when none is.
 *  @type {number | null} */
let busy = null;
/** The turn under way; one that was given up changes nothing any more. */
let turn = 0;
/** Ends the wait for the login servers. @type {{ at: number, end: () => void } | null} */
let deadline = null;
/** The load (its time) the last sync was for. @type {number | null} */
let synced = null;
/** How many loads running told of no machine at all, up to the load `load`. */
let empty = { load: /** @type {number | null} */ (null), count: 0 };
let followed = 0;
/** When the entries were last read, and Herdr's machines then. */
let looked = { at: 0, machines: "" };
/** The machines to connect again, asked for and not begun, and whether the user was told that the
 *  host key changed. @type {Map<string, boolean>} */
const again = new Map();
/** The machines whose core said that it is this computer's, and the address it was asked at.
 *  @type {Map<string, string | null | undefined>} */
const mine = new Map();
/** The machines that refused the sign-in: when, at which address, and the reason to show.
 *  @type {Map<string, { at: number, address: string | null | undefined, reason: string }>} */
const refused = new Map();

export function _resetForTests() {
  busy = null;
  turn++;
  deadline = null;
  synced = null;
  empty = { load: null, count: 0 };
  followed = 0;
  looked = { at: 0, machines: "" };
  again.clear();
  mine.clear();
  refused.clear();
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

/** Runs one turn, which gets its number. The runtime has no timers, so tick gives up one that takes
 *  too long. @param {(own: number) => Promise<void>} work */
async function takeTurn(work) {
  const own = ++turn;
  busy = Date.now();
  try {
    await work(own);
  } finally {
    if (turn === own) busy = null;
  }
}

/** Throws when the turn was given up: asked right before every change. @param {number} own */
function stillOn(own) {
  if (turn !== own) throw new Error("This try took too long");
}

/** Runs `work` while no other window changes entries. @param {number} own @param {() => Promise<void>} work */
async function alone(own, work) {
  const held = /** @type {{ by: string, at: number } | null | undefined} */ (shared(LEASE));
  if (held && held.by !== WINDOW && Date.now() - held.at < LEASE_MS) return;
  setShared(LEASE, { by: WINDOW, at: Date.now() });
  try {
    await work();
  } finally {
    if (turn === own) setShared(LEASE, null);
  }
}

/** The workspaces' login servers; the ones read before when they do not answer in time. */
async function readLogins() {
  const before = getMachines().logins;
  /** @type {Promise<typeof before>} */
  const late = new Promise((resolve) => {
    deadline = { at: Date.now() + LOGINS_MS, end: () => resolve(before) };
  });
  return Promise.race([listLogins().catch(() => before), late]);
}

/** Reads Herdr's list, this computer's network and what its ssh knows; entries: null when Herdr's
 *  list did not answer. */
async function readAll() {
  const logins = await readLogins();
  deadline = null;
  const [network, entries, hostsCommand] = await Promise.all([
    readNetwork(logins?.map((l) => l.login) ?? null),
    listEntries().catch(() => null),
    sshHasHostsCommand(),
  ]);
  // a change of Herdr's machines since stays for look, which reads their identity
  looked = { at: Date.now(), machines: looked.machines || JSON.stringify(herdrMachines()) };
  publish({ logins, network, ...(entries ? { entries } : {}) });
  return { network, entries, hostsCommand };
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

/** Removes an entry of the mod; not when the user has put another one under its name since.
 *  @param {Entry} entry @param {number} own @returns {Promise<boolean>} whether the name is free */
async function drop(entry, own) {
  const there = (await listEntries()).find((e) => e.name === entry.name);
  if (there && there.target !== entry.target) return false;
  stillOn(own);
  if (there) await removeEntry(entry.name);
  forget(entry.name);
  return true;
}

/** @typedef {{ used: Set<string>, own: number }} Job used: the names in use, also by adds under way;
 *    own: the turn */

/** The names Herdr has, for finding a free one. */
const usedNames = () =>
  new Set([
    ...getMachines().entries.map((e) => e.name.toLowerCase()),
    ...herdrMachines().map((m) => (m.name ?? "").toLowerCase()),
  ]);

/**
 * Adds a machine under a free name, the next one while herdr-core calls it taken.
 * @param {Machine} m @param {string} via @param {Job} job
 * @returns {Promise<{ name: string, refusal: Refusal | null }>}
 */
async function addUnderFreeName(m, via, { used, own }) {
  for (let n = 1; ; n++) {
    const name = herdrName(m.name, (x) => used.has(x));
    used.add(name);
    stillOn(own);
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
    mine.set(m.uuid, m.address);
    publish({ self: m.uuid });
    return null;
  }
  if (refusal.as) return link(m, refusal);
  const reason = wordsOf(refusal, parseAddress(m.address), null);
  if (refusal.kind === "needs_login")
    refused.set(m.uuid, { at: Date.now(), address: m.address, reason });
  return reason;
}

/**
 * Connects a machine; with an entry of the mod, that one goes only once the new one, or the core's
 * answer that it is the same, shows that the machine answers.
 * @param {Machine} m @param {string} via @param {Entry | null} old @param {Job} job
 * @returns {Promise<string | null>} the reason it is not connected; null when there is none
 */
async function connect(m, via, old, job) {
  const { name, refusal } = await addUnderFreeName(m, via, job);
  if (!old) return refusal && settle(m, refusal);
  if (!refusal) {
    if (await drop(old, job.own)) {
      await renameEntry(name, old.name).catch(() => renameEntry(name, old.name));
      forget(name);
    }
    return null;
  }
  if (refusal.as !== old.name || !(await drop(old, job.own))) return settle(m, refusal);
  const r = await addEntry(old.name, via);
  return r.ok ? null : settle(m, r);
}

/** connect, shown as "Connecting" meanwhile and its result at once: others may take longer.
 *  @param {Machine} m @param {string} via @param {Entry | null} old @param {Job} job */
async function connectShown(m, via, old, job) {
  setAdding(m.uuid, true);
  const reason = await connect(m, via, old, job).catch((e) => String(e?.message ?? e));
  await readEntries();
  if (turn !== job.own) return;
  setAdding(m.uuid, false);
  setProblem(m.uuid, reason);
}

/** One sync of Herdr's machines; nothing while one runs. */
export async function sync() {
  if (busy !== null || checking()) return;
  await takeTurn(pass);
}

/** Whether a core said that the machine at this address is this computer. @param {Machine} m */
const isMine = (m) => mine.has(m.uuid) && mine.get(m.uuid) === m.address;

/** Why the machine refused the sign-in a short time ago; null when it did not. @param {Machine} m */
function refusedWhy(m) {
  const r = refused.get(m.uuid);
  return r && r.address === m.address && Date.now() - r.at < REFUSED_MS ? r.reason : null;
}

const inWsl = () => window()?.platform === "windows" && Boolean(settings().wsl);

/** Whether the machines last read may be acted on: one answer without any is not believed. */
function believable() {
  const { machines, me, updated } = getMachines();
  if (updated === null || !me) return false;
  if (empty.load !== updated)
    empty = { load: updated, count: machines.length ? 0 : empty.count + 1 };
  return machines.length > 0 || empty.count > 1;
}

/** @param {number} own */
async function pass(own) {
  // these machines to the end: a later load has its own sync, and its own right to be believed
  const { machines, updated } = getMachines();
  synced = updated;
  const ok = believable();
  /** @param {string} reason */
  const none = (reason) =>
    publish({
      problems: new Map(machines.filter((m) => m.address).map((m) => [m.uuid, reason])),
    });
  if (inWsl()) return none(WSL);
  const { network, entries, hostsCommand } = await readAll();
  if (!entries || !ok || turn !== own) return;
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
      hostsCommand,
    });
  let text;
  try {
    text = await readTextFile(file());
  } catch (/** @type {any} */ e) {
    return none(`The known host keys could not be read: ${e?.message ?? e}`);
  }
  const wanted = plan(knownHosts(text));
  const self = machines.find((m) => isMine(m) || isThisComputer(m, ids, network));
  const todo = [
    ...wanted.add.filter((m) => !isMine(m)).map((machine) => ({ machine, entry: null })),
    ...wanted.replace,
  ];
  // the last reason stays until the machine was tried again
  const problems = new Map(wanted.problems);
  for (const { machine } of todo) {
    const last = refusedWhy(machine) ?? getMachines().problems.get(machine.uuid);
    if (last) problems.set(machine.uuid, last);
  }
  publish({ problems, self: self?.uuid ?? null });
  const dial = todo.filter((t) => refusedWhy(t.machine) === null);
  await alone(own, async () => {
    const job = { used: usedNames(), own };
    for (const e of entries.filter((x) => wanted.remove.includes(x.name)))
      if (await drop(e, own).catch(() => false)) job.used.delete(e.name.toLowerCase()); // else the next sync tries again
    try {
      await writeKeys((known) => plan(known).keys);
    } catch (/** @type {any} */ e) {
      for (const { machine } of dial) setProblem(machine.uuid, e.message);
      return;
    }
    await Promise.all(
      dial.map(({ machine, entry }) => {
        const way = wayTo(machine, network, [], file(), hostsCommand);
        return "via" in way ? connectShown(machine, way.via, entry, job) : null;
      }),
    );
    if (wanted.remove.length) await readEntries();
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
  again.set(uuid, getMachines().problems.get(uuid) === CHANGED);
  setAdding(uuid, true);
}

/** @param {string} uuid @param {boolean} told whether the user was told that the host key changed
 *  @param {number} own */
async function reconnect(uuid, told, own) {
  refused.delete(uuid);
  if (inWsl()) return setProblem(uuid, WSL);
  const { network, entries, hostsCommand } = await readAll();
  const m = machineOf(uuid);
  if (!m || !entries || turn !== own) return;
  const old = entries.find((e) => ownerUuid(e) === uuid) ?? null;
  if (old && connectionTo(uuid)?.state === "connected") return; // it came back meanwhile
  let way;
  try {
    // the user's word that a changed host key is right: the known ones do not count
    const known = told ? [] : (knownHosts(await readTextFile(file())).get(uuid) ?? []);
    way = wayTo(m, network, known, file(), hostsCommand);
    if ("reason" in way) return setProblem(uuid, way.reason);
    const { keys } = way;
    await writeKeys((all) => new Map(all).set(uuid, keys));
  } catch (/** @type {any} */ e) {
    return setProblem(uuid, e.message);
  }
  await connectShown(m, way.via, old, { used: usedNames(), own });
}

/** Serves what connectAgain asked for; it waits while another window changes entries. */
const serveAgain = () =>
  takeTurn((own) =>
    alone(own, async () => {
      for (const [uuid, told] of [...again]) {
        if (turn !== own) return;
        again.delete(uuid);
        await reconnect(uuid, told, own).finally(() => setAdding(uuid, false));
      }
    }),
  );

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
  if (checking()) return;
  if (deadline && now >= deadline.at) deadline.end();
  if (busy !== null && now - busy >= LEASE_MS) {
    turn++;
    busy = null;
    publish({ adding: new Set(again.keys()) });
  }
  if (busy !== null) return look(now);
  const { updated } = getMachines();
  if (updated !== null && updated !== synced) return sync();
  if (again.size) return serveAgain();
  if (await followSignIn(now)) return sync();
  await look(now);
}
