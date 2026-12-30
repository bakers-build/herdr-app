// machine/address: a machine's SSH address from bakers as an entry of ssh's config, and the name it
// has there. The address is text from the server and ends up in the user's ssh config, so only a
// strict form of it gets there (parseAddress). Pure.

/** @typedef {{ user: string, host: string, port: number | null }} Address */

const ADDRESS = /^ssh:\/\/([A-Za-z_][\w.-]*)@([A-Za-z0-9][A-Za-z0-9.-]*)(?::(\d{1,5}))?\/?$/;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** The parts of ssh://user@host[:port]; null for anything else. @param {string | null | undefined} url
 *  @returns {Address | null} */
export function parseAddress(url) {
  const m = ADDRESS.exec(url ?? "");
  if (!m) return null;
  const port = m[3] === undefined ? null : Number(m[3]);
  if (port !== null && (port < 1 || port > 65535)) return null;
  return { user: m[1], host: m[2], port };
}

/**
 * The ssh host of each machine with a usable address, by uuid. Its name begins with bb-, so it never
 * hides a host of the user's. A machine keeps the name it has, and no other gets it: Herdr knows an
 * added machine by that name alone. ssh accepts the key of a first connection and refuses a changed
 * one, kept under the machine's uuid, and forwards neither the user's ssh agent nor X11.
 * @param {{ uuid: string, name: string, address?: string | null }[]} machines
 * @param {Record<string, string>} [names] the names given so far (namesIn)
 * @returns {Map<string, { name: string, block: string }>}
 */
export function sshHosts(machines, names = {}) {
  const hosts = new Map();
  const taken = new Set(Object.values(names));
  for (const m of machines) {
    const at = UUID.test(m.uuid) ? parseAddress(m.address) : null;
    if (!at) continue;
    const uuid = m.uuid.toLowerCase();
    const name = names[uuid] ?? herdrName(`bb-${m.name}`, (n) => taken.has(n));
    taken.add(name);
    const lines = [
      `Host ${name}`,
      `  HostName ${at.host}`,
      `  User ${at.user}`,
      ...(at.port === null ? [] : [`  Port ${at.port}`]),
      `  HostKeyAlias bakers-${uuid}`,
      "  StrictHostKeyChecking accept-new",
      "  ForwardAgent no",
      "  ForwardX11 no",
    ];
    hosts.set(m.uuid, { name, block: `${lines.join("\n")}\n` });
  }
  return hosts;
}

/**
 * What keeps the name of a machine that is gone: ssh finds no such address and says so. Without it
 * the name could lead to another computer in the private network. A Match is no Host, so Herdr's list
 * does not show it.
 * @param {string} uuid @param {string} name
 */
export const goneHost = (uuid, name) =>
  `Match originalhost ${name}\n  HostName ${name}.gone-from-bakers.invalid\n  HostKeyAlias bakers-${uuid}\n`;

const NAMED =
  /^(?:Host|Match originalhost) ([a-z0-9-]+)\n(?: {2}.*\n)*? {2}HostKeyAlias bakers-([0-9a-f-]{36})$/gm;

/** The name of every machine in the mod's file, gone ones too, by uuid in lower case.
 *  @param {string} text @returns {Record<string, string>} */
export const namesIn = (text) =>
  Object.fromEntries([...text.matchAll(NAMED)].map(([, name, uuid]) => [uuid, name]));

const NAME_MAX = 32;
/** What Herdr reads as a terminal's id: t14. */
const TERMINAL_ID = /^t[1-9][0-9bcdfghjkmnpqrstvwxyz]*$/;

/** A free, valid Herdr name for a machine. @param {string} name @param {(name: string) => boolean} taken */
export function herdrName(name, taken) {
  const base =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+/, "")
      .slice(0, NAME_MAX)
      .replace(/-+$/, "") || "machine";
  for (let n = 1; ; n++) {
    const suffix = n === 1 ? "" : `-${n}`;
    const full = `${base.slice(0, NAME_MAX - suffix.length)}${suffix}`;
    if (!taken(full) && !TERMINAL_ID.test(full)) return full;
  }
}
