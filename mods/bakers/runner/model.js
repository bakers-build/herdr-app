// runner/model: a runner (the server's bb_conductor) as the mod uses it, and which of its fields
// may be changed.
import { isOnline, isSilent } from "../core/liveness.js";
import { lockedBy, ownerOf } from "../machine/model.js";

/**
 * @typedef {{ uuid: string, label: string, name: string | null, status: string | null,
 *   online: boolean, silent: boolean, folder: string | null, autostart: boolean | null, assignment: string | null,
 *   machine: string | null, project: { uuid: string, name: string } | null,
 *   owner: import("../machine/model.js").Owner | null }} Runner
 *   name: its variant (conductor_name); status: the server's word, which a crash leaves at online;
 *   online: by the CLI's rule; silent: heartbeat and
 *   lease have both lapsed; autostart: null when the server does not tell; folder: its checkout; machine: the machine's uuid
 */

/** The runner fields the owner may change: autostart has a bakers tool. The assignment joins once
 *  a live check showed that the server takes it (plan of HERDRAPP-53, task 1). @type {string[]} */
export const WRITABLE = ["autostart"];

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
});

/** @param {string} field @param {Runner} runner @param {{ uuid: string } | null} me */
export const whyLocked = (field, runner, me) => lockedBy(WRITABLE, field, runner, me);
