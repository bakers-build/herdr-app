// machine/plan: which of Herdr's machines to add, remove and replace so that they match the bakers
// machines, and why a machine cannot be connected. A pure function: machine/sync.js reads what goes
// in and carries out what comes out. Entries added by hand are only ever read.
import { ownerUuid, parseAddress, sameWay, viaLine } from "./address.js";
import { isSelf, mergeKeys, peerOf } from "./network.js";

/** @typedef {import("./model.js").Machine} Machine */
/** @typedef {import("./entries.js").Entry} Entry */
/** @typedef {import("./network.js").Network} Network */
/** @typedef {Record<string, { uuid: string, address: string }>} Cores the bakers machine a hand-added
 *   entry's core was found to be, by core id, and the address it was found at */

export const CHANGED = "Its host key changed. Connect again if that is right";

/** @param {string} a @param {string} b */
const same = (a, b) => a.toLowerCase() === b.toLowerCase();

/** Whether the machine is this computer. @param {Machine} m @param {Record<string, string>} ids
 *  @param {Network | null} network */
export function isThisComputer(m, ids, network) {
  if (m.hostKey && ids[""] && same(ids[""], m.hostKey)) return true;
  const at = parseAddress(m.address);
  return Boolean(at && network && isSelf(network, at.host));
}

/** Whether an entry added by hand is known to be the machine. @param {Entry} e @param {Machine} m
 *  @param {Record<string, string>} ids @param {Cores} cores */
function isKnownAs(e, m, ids, cores) {
  if (m.hostKey && ids[e.name] && same(ids[e.name], m.hostKey)) return true;
  const core = e.id === null ? null : cores[e.id];
  return core?.uuid === m.uuid && core.address === m.address;
}

/**
 * The command to connect a machine with and the host keys to accept, or why there is none.
 * @param {Machine} m @param {Network} network @param {string[]} known @param {string} knownHosts
 * @param {boolean} [hostsCommand] whether ssh knows KnownHostsCommand
 * @returns {{ via: string, keys: string[] } | { reason: string }}
 */
export function wayTo(m, network, known, knownHosts, hostsCommand) {
  if (network.state !== "joined") return { reason: network.reason ?? "No private network" };
  const at = parseAddress(m.address);
  if (!at) return { reason: "Its SSH address is not understood" };
  const peer = peerOf(network, at.host);
  if (!peer) {
    const where =
      network.several && network.login ? `, this computer is signed in to ${network.login}` : "";
    return { reason: `The private network does not show it to you${where}` };
  }
  if (!peer.keys.length) return { reason: "The private network reports no host key for it" };
  const keys = mergeKeys(known, peer.keys);
  if (keys === "changed") return { reason: CHANGED };
  if (!peer.online) return { reason: "It is offline in the private network" };
  try {
    return { via: viaLine(m.uuid, at, knownHosts, hostsCommand), keys };
  } catch (/** @type {any} */ e) {
    return { reason: e.message };
  }
}

/**
 * @param {{ machines: Machine[], entries: Entry[], ids: Record<string, string>, cores: Cores,
 *   network: Network, known: Map<string, string[]>, knownHosts: string, hostsCommand?: boolean }} input
 *   ids: the machine_id by Herdr name ("" is this computer); known: the host keys accepted so far;
 *   knownHosts: the path of their file; hostsCommand: as for wayTo
 * @returns {{ remove: string[], add: Machine[], replace: { entry: Entry, machine: Machine }[],
 *   problems: Map<string, string>, keys: Map<string, string[]> }}
 *   problems: a machine's uuid to why it is not connected; keys: the host keys to accept from now on
 */
export function changes(input) {
  const { machines, entries, ids, cores, network, known, knownHosts, hostsCommand } = input;
  const keys = new Map(known);
  const problems = new Map();
  /** @type {string[]} */
  const remove = [];
  /** @type {Machine[]} */
  const add = [];
  /** @type {{ entry: Entry, machine: Machine }[]} */
  const replace = [];
  const byHand = entries.filter((e) => ownerUuid(e) === null);
  const seen = new Set(machines.map((m) => m.uuid.toLowerCase()));
  for (const e of entries) {
    const owner = ownerUuid(e);
    if (owner !== null && !seen.has(owner)) remove.push(e.name);
  }
  for (const m of machines) {
    const own = entries.filter((e) => ownerUuid(e) === m.uuid.toLowerCase());
    // the server does not say whether it has one: nothing is concluded
    if (m.address === undefined) continue;
    if (
      !m.address ||
      isThisComputer(m, ids, network) ||
      byHand.some((e) => isKnownAs(e, m, ids, cores))
    ) {
      remove.push(...own.map((e) => e.name));
      continue;
    }
    const way = wayTo(m, network, known.get(m.uuid) ?? [], knownHosts, hostsCommand);
    if ("reason" in way) {
      problems.set(m.uuid, way.reason);
      continue;
    }
    keys.set(m.uuid, way.keys);
    if (!own.length) {
      add.push(m);
      continue;
    }
    // every window keeps the same one, whatever its Herdr folder
    const kept = own.find((e) => sameWay(e.target, way.via)) ?? own[0];
    remove.push(...own.filter((e) => e !== kept).map((e) => e.name));
    // another folder's entry is right while it works; one that is down may miss that folder's keys
    const works = sameWay(kept.target, way.via) && kept.state !== "unreachable";
    if (kept.target !== way.via && !works) replace.push({ entry: kept, machine: m });
  }
  return { remove, add, replace, problems, keys };
}
