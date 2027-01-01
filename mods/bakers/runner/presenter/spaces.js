// runner/presenter/spaces: a row of the modal Spaces (view/spaces.js): a runner, its machine and the
// folder a space opens there. Who has such rows builds them here: the project's runners (checkout.js)
// and the runners that worked on a ticket (ticket/presenter/spaces.js).
import { home } from "herdr";
import { classify } from "../../core/errors.js";
import { connectionTo, machineOf } from "../../machine/state.js";
import { getRunners } from "../store.js";

/**
 * @typedef {{ runner: string, label: string, online: boolean, owner: string | null, at: string,
 *   herdr: string | null, machine: string, folder: string | null, name: string,
 *   reason: string | null }} SpaceRow
 *   owner: null when it is yours; at: the machine's uuid; herdr: its name in Herdr, null for this
 *   computer; machine: its name for a person; folder: normalized; name: what a new space is called;
 *   reason: why no space can be made, null when one can
 */

/** A folder as two spellings of it compare: no trailing slash, and ~ on this computer as the home
 *  folder. Symlinks, and ~ elsewhere, would need a command there and stay as they are.
 *  @param {string} folder @param {string | null} herdr @returns {string} */
export function normalized(folder, herdr) {
  const full = herdr === null ? folder.replace(/^~(?=\/|$)/, () => home()) : folder;
  return full.replace(/\/+$/, "") || "/";
}

/** The row at its machine; null when Herdr is not connected to it now.
 *  @param {string | null} machine its uuid
 *  @param {Omit<SpaceRow, "at" | "herdr" | "machine">} row @returns {SpaceRow | null} */
export function rowAt(machine, row) {
  const c = connectionTo(machine);
  if (!machine || c?.state !== "connected") return null;
  const herdr = c.herdr ?? null;
  return {
    ...row,
    at: machine,
    herdr,
    machine: herdr === null ? "This computer" : (machineOf(machine)?.name ?? herdr),
    folder: row.folder && normalized(row.folder, herdr),
  };
}

/** @param {string} a @param {string} b */
const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** This computer first, then by machine, then by folder. @param {(SpaceRow | null)[]} rows
 *  @returns {SpaceRow[]} */
export const inOrder = (rows) =>
  rows
    .filter((r) => r !== null)
    .sort(
      (a, b) =>
        Number(a.herdr !== null) - Number(b.herdr !== null) ||
        compare(a.machine.toLowerCase(), b.machine.toLowerCase()) ||
        compare(a.herdr ?? "", b.herdr ?? "") ||
        compare(a.folder ?? "", b.folder ?? ""),
    );

/** How Herdr reaches these machines, each once; "" when bakers tells none of them.
 *  @param {(string | null)[]} machines uuids */
export function connectionTexts(machines) {
  const texts = machines.flatMap((uuid) => {
    const m = machineOf(uuid);
    const c = connectionTo(uuid);
    return m && c ? [`${m.name}: ${c.text}`] : [];
  });
  return [...new Set(texts)].sort((a, b) => compare(a.toLowerCase(), b.toLowerCase())).join("; ");
}

/** The owner's name of a runner; null when it is yours or nobody's name is known.
 *  @param {import("../model.js").Runner | null} runner */
export function ownerName(runner) {
  const { me } = getRunners();
  return me && runner?.owner?.uuid === me.uuid ? null : (runner?.owner?.name ?? null);
}

/** Why nothing can be said of the runners yet; null once they were read. */
export function whyUnread() {
  const { updated, error } = getRunners();
  if (error) return `The runners could not be read: ${classify(error)?.message}`;
  return updated === null ? "Loading the runners…" : null;
}
