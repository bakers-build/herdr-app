// machine/sync: keeps Herdr's machines like the bakers machines. The window task (tick) syncs after
// each good load: it compares the two lists (machine/plan.js), removes and adds through `hc machine`,
// and leaves the rest to Herdr, which keeps a connection, dials a lost one again and refuses doubles.
// Every answer goes to machine/state.js, which the overlay, the ticket and the filter read. An
// overlay's tasks end when it closes, so its actions only ask (connectAgain, signIn).
import {
  checking,
  machines as herdrMachines,
  run,
  setShared,
  settings,
  shared,
  window,
} from "herdr";
import { ownerUuid, parseAddress } from "./address.js";
import { signInArgs } from "./commands.js";
import { addEntry, listEntries, removeEntry, wordsOf } from "./entries.js";
import { readNetwork } from "./network.js";
import { changes, isKnownAs, isThisComputer } from "./plan.js";
import {
  connectionTo,
  getMachines,
  identities,
  readIdentities,
  rememberedCores,
  setMachines,
  touch,
} from "./state.js";

/** @typedef {import("./model.js").Machine} Machine */
/** @typedef {import("./entries.js").Entry} Entry */

/** How many names are tried for a machine: herdr-core keeps its own name, which it does not list. */
const NAME_TRIES = 5;
/** After the sign-in was opened, tailscale is asked so long and so often whether it is done. */
const FOLLOW_MS = 600_000;
const FOLLOW_EVERY_MS = 3000;
/** How often the reason of an entry that is down is read again. */
const LOOK_EVERY_MS = 10_000;
/** How long connect again waits after herdr-core did not answer. */
const RETRY_MS = 5000;

const ASKED_AT = "bakers.networkAskedAt";
const WSL = "Herdr with its core in WSL is not connected automatically";

/** Whether a sync is under way; Herdr stops a call that does not end, so each sync ends. */
let busy = false;
/** The load (its time) the last sync was for. @type {number | null} */
let synced = null;
/** How many loads running told of no machine at all. */
let empty = 0;
let followed = 0;
/** When the entries were last read, and Herdr's machines then. */
let looked = { at: 0, machines: "" };
/** The machines the user asked to connect again. @type {Set<string>} */
let again = new Set();
/** When herdr-core last did not list its machines. */
let failedAt = 0;
/** Why the last try at a machine failed, by uuid. @type {Map<string, string>} */
let tried = new Map();
/** The machine whose core said that it is this computer's, at that address. @type {Machine | null} */
let mine = null;

export function _resetForTests() {
  busy = false;
  synced = null;
  empty = 0;
  followed = 0;
  looked = { at: 0, machines: "" };
  again = new Set();
  failedAt = 0;
  tried = new Map();
  mine = null;
}

/** @param {Partial<ReturnType<typeof getMachines>>} patch */
const publish = (patch) => {
  setMachines(patch);
  touch();
};

/** Shows a machine as being connected, without its last reason. @param {string} uuid */
function showConnecting(uuid) {
  const { problems, adding } = getMachines();
  tried.delete(uuid);
  publish({
    problems: new Map([...problems].filter(([id]) => id !== uuid)),
    adding: new Set([...adding, uuid]),
  });
}

/** Shows what came of it. @param {string} uuid @param {string | null} reason why it is not connected */
function showResult(uuid, reason) {
  const problems = new Map(getMachines().problems);
  if (reason === null) problems.delete(uuid);
  else {
    problems.set(uuid, reason);
    tried.set(uuid, reason);
  }
  const adding = new Set([...getMachines().adding].filter((id) => id !== uuid));
  publish({ problems, adding });
}

/** Reads the entries again; the old ones stay when Herdr does not answer. */
async function readEntries() {
  const entries = await listEntries().catch(() => null);
  if (entries) publish({ entries });
}

const network = () => readNetwork(getMachines().logins?.map((l) => l.login) ?? null);

/** Removes an entry of the mod, unless the user has put another one under its name since.
 *  @param {Entry} entry */
async function drop({ name, target }) {
  if (!(await listEntries()).some((e) => e.name === name && e.target === target)) return;
  await removeEntry(name);
  // the name may mean another machine from now on
  const { [name]: _, ...ids } = identities();
  setShared("bakers.machineIds", ids);
}

/**
 * The core is already added as the entry `as`: that one is the machine from now on, unless it is
 * known to be another one (a copy of it).
 * @param {Machine} m @param {string} as @returns {Promise<boolean>} whether it is the machine
 */
async function link(m, as) {
  const e = (await listEntries()).find((x) => x.name === as);
  if (!e?.id) return false;
  const owner = ownerUuid(e);
  if (owner) return owner === m.uuid; // another window was faster
  const cores = rememberedCores();
  if (getMachines().machines.some((x) => x.uuid !== m.uuid && isKnownAs(e, x, identities(), cores)))
    return false;
  setShared("bakers.machineCores", { ...cores, [e.id]: { uuid: m.uuid, address: m.address } });
  return true;
}

/** Adds a machine, under another name while herdr-core calls one taken; it dials the machine first.
 *  @param {import("./plan.js").Add} add @param {(m: Machine) => string} freeName
 *  @returns {Promise<string | null>} why it is not connected; null when there is no reason */
async function connect({ machine, name, via }, freeName) {
  let r = await addEntry(name, via);
  for (let n = 1; !r.ok && r.kind === "name_taken" && n < NAME_TRIES; n++)
    r = await addEntry(freeName(machine), via);
  if (r.ok) return null;
  if (/is this core/.test(r.message)) {
    mine = machine;
    publish({ self: machine.uuid });
    return null;
  }
  if (r.as) return (await link(machine, r.as)) ? null : r.message;
  return wordsOf({ ...r, target: via }, parseAddress(machine.address), null);
}

/** Whether the machines last read may be acted on: one answer without any is not believed. */
function believable() {
  const { machines, me, updated } = getMachines();
  if (updated === null || !me) return false;
  if (updated !== synced) empty = machines.length ? 0 : empty + 1;
  return empty !== 1;
}

/** @param {number} now */
async function pass(now) {
  // these machines to the end: a later load has its own sync, and its own right to be believed
  const { machines, updated } = getMachines();
  const ok = believable();
  synced = updated;
  if (window()?.platform === "windows" && settings().wsl) {
    again = new Set();
    const problems = new Map(machines.filter((m) => m.address).map((m) => [m.uuid, WSL]));
    return publish({ problems, adding: new Set() });
  }
  looked = { at: Date.now(), machines: looked.machines || JSON.stringify(herdrMachines()) };
  const [net, entries] = await Promise.all([
    network(),
    listEntries().catch((e) => String(e?.message ?? e)),
  ]);
  if (typeof entries === "string") {
    // what the user asked for is tried again soon, and says why it waits
    failedAt = now;
    const problems = new Map(getMachines().problems);
    for (const id of again) problems.set(id, `herdr-core does not answer: ${entries}`);
    return publish({ network: net, adding: new Set(), problems });
  }
  publish({ network: net, adding: new Set(), entries });
  // one that came back meanwhile is left alone
  const anew = new Set([...again].filter((id) => connectionTo(id)?.state !== "connected"));
  again = new Set();
  if (!ok) return;
  const ids = identities();
  const self =
    machines.find(
      (m) => isThisComputer(m, ids, net) || (m.uuid === mine?.uuid && m.address === mine.address),
    )?.uuid ?? null;
  const cores = rememberedCores();
  const todo = changes({ machines, entries, ids, cores, network: net, self, again: anew });
  // what the last try at a machine said stays until it was tried again
  const problems = new Map(todo.problems);
  for (const { machine } of todo.add) {
    const last = tried.get(machine.uuid);
    if (last) problems.set(machine.uuid, last);
  }
  tried = new Map();
  publish({ problems, self });
  // one that fails is tried again by the next sync
  await Promise.all(todo.remove.map((e) => drop(e).catch(() => {})));
  await Promise.all(
    todo.add.map(async (add) => {
      const { uuid } = add.machine;
      if (!problems.has(uuid)) showConnecting(uuid);
      const reason = await connect(add, todo.freeName).catch((e) => String(e?.message ?? e));
      await readEntries();
      showResult(uuid, reason);
    }),
  );
  if (todo.remove.length) await readEntries();
}

/** One sync of Herdr's machines; nothing while one runs. @param {number} [now] */
export async function sync(now = Date.now()) {
  if (checking() || busy) return;
  busy = true;
  try {
    await pass(now);
  } finally {
    busy = false;
  }
}

/**
 * Connect again, asked for by the user. An entry added by hand signs in in a tab; any other machine
 * is added anew by the window task: for a command like the mod's, herdr-core skips the login.
 * @param {string} uuid
 */
export function connectAgain(uuid) {
  const name = connectionTo(uuid)?.herdr;
  const entry = getMachines().entries.find((e) => e.name === name);
  if (name && !(entry && ownerUuid(entry))) {
    run("tab.new", { name: `Connect ${name}`, argv: ["hc", "machine", "login", name] });
    return;
  }
  again.add(uuid);
  failedAt = 0;
  showConnecting(uuid);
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
  const was = getMachines().network;
  const asked = Number(shared(ASKED_AT) ?? 0);
  if (was?.state === "joined" || now - asked > FOLLOW_MS || now - followed < FOLLOW_EVERY_MS)
    return false;
  followed = now;
  const net = await network();
  if (JSON.stringify(net) !== JSON.stringify(was)) publish({ network: net });
  return net.state === "joined";
}

/** Reads the entries again when Herdr's machines changed, with the machines' identities, and while
 *  one is down. @param {number} now */
async function look(now) {
  if (!looked.at) return; // the first sync reads them
  const list = herdrMachines();
  const machines = JSON.stringify(list);
  const changed = machines !== looked.machines;
  const down = list.some((m) => m.layout !== "ready");
  if (!changed && !(down && now - looked.at >= LOOK_EVERY_MS)) return;
  looked = { at: now, machines };
  await Promise.all([readEntries(), changed ? readIdentities() : null]);
}

/** The window task, every second. @param {number} [now] */
export async function tick(now = Date.now()) {
  if (checking()) return;
  if (busy) return look(now);
  const { updated } = getMachines();
  const asked = again.size > 0 && now - failedAt >= RETRY_MS;
  if ((updated !== null && updated !== synced) || asked) return sync(now);
  if (await followSignIn(now)) return sync(now);
  await look(now);
}
