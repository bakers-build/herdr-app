// machine/sync: Herdr's machines follow the bakers machines, one to one. Once per start, after the
// first good load (runner/store.js), the two lists are compared: a machine Herdr does not have is
// added, an entry of the mod that is gone from bakers is removed, one with another address is
// replaced. Entries added by hand are never touched (ownerUuid tells them apart). The rest is
// Herdr's: it refuses this computer and a machine it already has, and keeps the connections.
import { checking, hc } from "herdr";
import { herdrName, ownerUuid, parseAddress, viaLine } from "./address.js";
import { getMachines } from "./state.js";

/** @typedef {import("./model.js").Machine} Machine */
/** @typedef {{ name: string, target: string, via?: boolean }} Entry one of Herdr's machines */

/** How many names are tried: herdr-core keeps its own name, which it does not list. */
const NAME_TRIES = 5;

let done = false;
export function _resetForTests() {
  done = false;
}

/** The window task: compares the lists once, as soon as the machines are loaded. */
export async function syncOnce() {
  const { machines, updated } = getMachines();
  if (done || updated === null || checking()) return;
  done = true;
  // one odd answer must not remove every entry
  if (machines.length) await follow(machines).catch(() => {});
}

/** @param {Machine[]} machines */
async function follow(machines) {
  /** @type {Entry[]} */
  const entries = JSON.parse((await hc(["machine", "ls", "--json"])).stdout).machines;
  const names = new Set(entries.map((e) => e.name));
  /** @param {Machine} m a free name for it, given out once */
  const freeName = (m) => {
    const name = herdrName(m.name, (n) => names.has(n));
    names.add(name);
    return name;
  };
  const known = new Set(machines.map((m) => m.uuid.toLowerCase()));
  const gone = entries.filter((e) => {
    const uuid = ownerUuid(e);
    return uuid !== null && !known.has(uuid);
  });
  // side by side: herdr-core dials a machine before it adds it, and one may not answer
  await Promise.allSettled([
    ...gone.map(remove),
    ...machines.map((m) =>
      match(
        m,
        entries.filter((e) => ownerUuid(e) === m.uuid.toLowerCase()),
        freeName,
      ),
    ),
  ]);
}

/** Gives a machine its one entry. A refused one is tried again at the next start.
 *  @param {Machine} m @param {Entry[]} own the entries the mod has for it
 *  @param {(m: Machine) => string} freeName */
async function match(m, own, freeName) {
  const address = parseAddress(m.address);
  if (!address) return;
  const via = viaLine(m.uuid, address);
  const right = own.find((e) => e.target === via);
  for (const e of own) if (e !== right) await remove(e);
  if (right) return;
  let name = own[0]?.name ?? freeName(m);
  for (let n = 1; (await add(name, via)) === "name_taken" && n < NAME_TRIES; n++)
    name = freeName(m);
}

/** @param {Entry} entry */
async function remove({ name }) {
  if ((await hc(["machine", "rm", name])).code !== 0) throw new Error(`${name} was not removed`);
}

/** @param {string} name @param {string} via @returns {Promise<string | null>} why it was refused */
async function add(name, via) {
  const r = await hc(["machine", "add", "--name", name, "--via", via, "--json"]);
  return r.code === 0 ? null : JSON.parse(r.stderr).error.kind;
}
