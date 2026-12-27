// machine/presenter/filter: the Machines filter as popup rows and as the filter bar's label.
import { chosenMachines, connectionTo, getMachines, NO_MACHINE } from "../state.js";

/** @typedef {import("../model.js").Machine} Machine */

/** By name without regard to case: Herdr's QuickJS ignores localeCompare's options.
 *  @param {Machine} a @param {Machine} b */
const byName = (a, b) => {
  const x = a.name.toLowerCase();
  const y = b.name.toLowerCase();
  return x < y ? -1 : x > y ? 1 : 0;
};

const STATE = {
  connected: "Connected",
  connecting: "Connecting",
  unreachable: "Not reachable",
  "no-address": "No SSH address",
  "not-set-up": "Not connected",
};

/** "Connected · 7/20": how Herdr reaches it, and the tickets it has of those it takes.
 *  @param {Machine} m */
function note(m) {
  const c = connectionTo(m.uuid);
  const here = c?.state === "connected" && c.herdr === null;
  const how = here ? "This computer" : STATE[c?.state ?? "not-set-up"];
  if (m.taken === null) return how;
  return `${how} · ${m.taken}${m.max === null ? "" : `/${m.max}`}`;
}

/** All machines, No machine, then the machines by name, each marked when chosen.
 *  @returns {{ key: string, label: string, current: boolean, hint?: string, all?: boolean,
 *    separator?: boolean, machine?: string }[]} */
export function machineRows() {
  const chosen = chosenMachines();
  /** @param {string} id @param {string} label */
  const row = (id, label) => {
    const on = chosen.includes(id);
    return { key: id, label: `${on ? "✓ " : ""}${label}`, current: on, machine: id };
  };
  return [
    { key: "all", label: "All machines", current: !chosen.length, all: true },
    row(NO_MACHINE, "No machine"),
    ...[...getMachines().machines].sort(byName).map((m, i) => ({
      ...row(m.uuid, m.name),
      hint: note(m),
      separator: i === 0,
    })),
  ];
}

/**
 * The filter bar's label: all, the one chosen, or the first and how many more.
 * @param {string[]} chosen @param {{ uuid: string, name: string }[]} machines
 */
export function machinesLabel(chosen, machines) {
  if (!chosen.length) return "Machines: all";
  const names = chosen
    .map((id) => (id === NO_MACHINE ? "none" : machines.find((m) => m.uuid === id)?.name))
    .filter(Boolean);
  if (!names.length) return `Machines: ${chosen.length} chosen`;
  return `Machines: ${names[0]}${chosen.length > 1 ? ` +${chosen.length - 1}` : ""}`;
}
