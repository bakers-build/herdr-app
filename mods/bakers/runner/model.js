// runner/model: a runner (the server's bb_conductor) as the mod uses it, and which of its fields
// may be changed.
import { isOnline, isSilent } from "../core/liveness.js";
import { ownerOf } from "../machine/model.js";

export { whyLocked } from "../machine/model.js";

/**
 * @typedef {{ uuid: string, label: string, name: string | null, status: string | null,
 *   online: boolean, silent: boolean, folder: string | null, autostart: boolean | null, assignment: string | null,
 *   machine: string | null, project: { uuid: string, name: string } | null,
 *   owner: import("../machine/model.js").Owner | null, executor: string | null }} Runner
 *   name: its variant (conductor_name); status: the server's word, which a crash leaves at online;
 *   online: by the CLI's rule; silent: heartbeat and
 *   lease have both lapsed; autostart: null when the server does not tell; folder: its checkout; machine: the machine's uuid;
 *   executor: the plugin its agents' terminals are in, null while unknown
 */

/** The states of a run that is active. The server's `closed` does not tell: it is false on expired runs too. */
export const ACTIVE_RUN_STATES = ["claimed", "running"];

/** @param {any} c a normalized bb_conductor, its machine, project and owner included @returns {Runner} */
export const toRunner = (c) => ({
  uuid: c.id,
  label: c.label ?? c.conductor_name ?? c.id,
  name: c.conductor_name ?? null,
  status: c.status ?? null,
  online: isOnline(c, Date.now()),
  silent: isSilent(c, Date.now()),
  folder: c.workspace_root || null,
  autostart: c.autostart == null ? null : Boolean(c.autostart),
  assignment: c.assignment ?? null,
  machine: c.machine?.id ?? null,
  project: c.project_id?.id
    ? { uuid: c.project_id.id, name: c.project_id.name ?? c.project_id.id }
    : null,
  owner: ownerOf(c.owner_user_id),
  executor: c.executor ?? null,
});
