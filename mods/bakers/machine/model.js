// machine/model: a bakers machine as the mod uses it, and which of its fields may be changed.

/**
 * @typedef {{ uuid: string, name: string | null }} Owner
 * @typedef {{ uuid: string, hostKey: string, name: string, max: number | null,
 *   taken: number | null, owner: Owner | null, address: string | null | undefined,
 *   sshUser: string | null, privateNetwork: boolean | null }} Machine
 *   hostKey: the machine_id of its machine.config.js, its identity; max: the runs it takes at
 *   once; address: null when bakers has none, undefined when the server does not say
 */

/**
 * The machine fields the owner may write with `bakers dropsh update`. A field joins once a live
 * check showed that the server takes it (plan of HERDRAPP-53, task 1); until then it is read only.
 * @type {string[]}
 */
export const WRITABLE = [];

/** The related user; its name is null when the reader may not see it. @param {any} u @returns {Owner | null} */
export const ownerOf = (u) =>
  u?.id ? { uuid: u.id, name: u.display_name ?? u.name ?? null } : null;

/** @param {any} m a normalized bb_machine, its owner included @returns {Machine} */
export const toMachine = (m) => ({
  uuid: m.id,
  hostKey: String(m.host_key ?? ""),
  name: m.name ?? m.label ?? m.host_key ?? m.id,
  max: m.max_parallel ?? null,
  taken: m.tickets_taken ?? m.current_load ?? null,
  owner: ownerOf(m.owner_user_id),
  address: m.connection_url,
  sshUser: m.ssh_user ?? null,
  privateNetwork: m.private_network ?? null,
});

/** Without it nobody can say whose a machine or runner is. */
export const UNKNOWN_USER = "Who you are in bakers is not known yet";

/** Who may do it instead: "Only pg". @param {{ owner: Owner | null }} entity */
export const onlyOwner = (entity) => `Only ${entity.owner?.name ?? "its owner"}`;

/**
 * Why a field is read only, or null when it can be changed.
 * @param {string[]} writable @param {string} field
 * @param {{ owner: Owner | null }} entity @param {{ uuid: string } | null} me
 * @returns {string | null}
 */
export function lockedBy(writable, field, entity, me) {
  if (!me) return UNKNOWN_USER;
  if (entity.owner?.uuid !== me.uuid) return `${onlyOwner(entity)} can change it`;
  return writable.includes(field) ? null : "Can only be changed on the web";
}

/** @param {string} field @param {Machine} machine @param {{ uuid: string } | null} me */
export const whyLocked = (field, machine, me) => lockedBy(WRITABLE, field, machine, me);
