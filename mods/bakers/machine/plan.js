// machine/plan: which of Herdr's machines to add and remove so that they match the bakers machines,
// and why a machine cannot be connected. A pure function: machine/sync.js reads what goes in and
// carries out what comes out. Entries added by hand are only ever read.
import { herdrName, ownerUuid, parseAddress, viaLine } from "./address.js";
import { inNetwork, isSelf } from "./network.js";

/** @typedef {import("./model.js").Machine} Machine */
/** @typedef {import("./entries.js").Entry} Entry */
/** @typedef {import("./network.js").Network} Network */
/** @typedef {Record<string, { uuid: string, address: string }>} Cores the bakers machine a hand-added
 *   entry's core was found to be, by core id, and the address it was found at */
/** @typedef {{ machine: Machine, name: string, via: string }} Add */

/** @param {string | undefined} id a remembered machine_id @param {Machine} m */
const isId = (id, m) => Boolean(id && m.hostKey && id.toLowerCase() === m.hostKey.toLowerCase());

/** Whether an entry added by hand is known to be the machine. @param {Entry} e @param {Machine} m
 *  @param {Record<string, string>} ids @param {Cores} cores */
export function isKnownAs(e, m, ids, cores) {
  const core = e.id === null ? null : cores[e.id];
  return isId(ids[e.name], m) || (core?.uuid === m.uuid && core.address === m.address);
}

/** Whether the machine is this computer. @param {Machine} m @param {Record<string, string>} ids
 *  @param {Network} network */
export function isThisComputer(m, ids, network) {
  const at = parseAddress(m.address);
  return isId(ids[""], m) || Boolean(at && isSelf(network, at.host));
}

/** The command to connect a machine with, or why there is none. An address in the private network is
 *  not dialled from outside it: in a foreign network another computer could answer there.
 *  @param {Machine} m @param {Network} network @returns {{ via: string } | { reason: string }} */
function wayTo(m, network) {
  const at = parseAddress(m.address);
  if (!at) return { reason: "Its SSH address is not understood" };
  if (network.state !== "joined" && inNetwork(network, at.host))
    return { reason: network.reason ?? "No private network" };
  try {
    return { via: viaLine(m.uuid, at) };
  } catch (/** @type {any} */ e) {
    return { reason: e.message };
  }
}

/**
 * @param {{ machines: Machine[], entries: Entry[], ids: Record<string, string>, cores: Cores,
 *   network: Network, self: string | null, again: Set<string> }} input
 *   ids: the machine_id by Herdr name ("" is this computer); self: the machine this computer is;
 *   again: the machines to connect anew, their entry right or not
 * @returns {{ remove: Entry[], add: Add[], problems: Map<string, string>, freeName: (m: Machine) => string }}
 *   to be done in this order; problems: a machine's uuid to why it is not connected; freeName: a
 *   further name for a machine, each given out once
 */
export function changes({ machines, entries, ids, cores, network, self, again }) {
  /** @type {Map<string, string>} */
  const problems = new Map();
  /** @type {{ machine: Machine, name: string | null, via: string }[]} */
  const wanted = [];
  const byHand = entries.filter((e) => ownerUuid(e) === null);
  const seen = new Set(machines.map((m) => m.uuid.toLowerCase()));
  const remove = entries.filter((e) => {
    const owner = ownerUuid(e);
    return owner !== null && !seen.has(owner);
  });
  for (const m of machines) {
    // the server does not say whether it has one: nothing is concluded
    if (m.address === undefined) continue;
    const own = entries.filter((e) => ownerUuid(e) === m.uuid.toLowerCase());
    if (
      !m.address ||
      m.uuid === self ||
      isThisComputer(m, ids, network) ||
      byHand.some((e) => isKnownAs(e, m, ids, cores))
    ) {
      remove.push(...own);
      continue;
    }
    const way = wayTo(m, network);
    if ("reason" in way) {
      problems.set(m.uuid, way.reason);
      continue;
    }
    const right = again.has(m.uuid) ? undefined : own.find((e) => e.target === way.via);
    remove.push(...own.filter((e) => e !== right));
    if (!right) wanted.push({ machine: m, name: own[0]?.name ?? null, via: way.via });
  }
  const used = new Set(
    [...entries.filter((e) => !remove.includes(e)), ...wanted].map((x) => x.name?.toLowerCase()),
  );
  /** @param {Machine} m */
  const freeName = (m) => {
    const name = herdrName(m.name, (n) => used.has(n));
    used.add(name);
    return name;
  };
  const add = wanted.map(({ machine, name, via }) => ({
    machine,
    name: name ?? freeName(machine),
    via,
  }));
  return { remove, add, problems, freeName };
}
