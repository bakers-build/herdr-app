// machine/address: a machine's SSH address from bakers as the command Herdr connects with. The
// address is text from the server and ends up in a shell line, so only a strict form of it gets
// there (parseAddress). The command carries the machine's uuid as its host key alias: that is the
// mark by which the mod knows its own entries among Herdr's machines (ownerUuid). Pure.

/** @typedef {{ user: string, host: string, port: number | null }} Address */

const ADDRESS = /^ssh:\/\/([A-Za-z_][\w.-]*)@([A-Za-z0-9][A-Za-z0-9.-]*)(?::(\d{1,5}))?\/?$/;
const UUID = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
const WHOLE_UUID = new RegExp(`^${UUID}$`, "i");
const MARK = new RegExp(`(?:^|\\s)-o HostKeyAlias=bakers-(${UUID})(?=\\s|$)`, "i");

/** The name ssh keeps the machine's host key under. @param {string} uuid */
export const hostAlias = (uuid) => `bakers-${uuid.toLowerCase()}`;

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
 * The command Herdr connects to the machine with: ssh accepts the host key of a first connection and
 * refuses a changed one, and forwards neither the user's ssh agent nor X11.
 * @param {string} uuid the machine @param {Address} address
 */
export function viaLine(uuid, address) {
  if (!WHOLE_UUID.test(uuid)) throw new Error("This machine has no usable id");
  return [
    "ssh -T -a -x -o BatchMode=yes -o ConnectTimeout=10 -o ServerAliveInterval=15",
    "-o ServerAliveCountMax=4 -o StrictHostKeyChecking=accept-new",
    `-o HostKeyAlias=${hostAlias(uuid)}`,
    ...(address.port === null ? [] : [`-p ${address.port}`]),
    `-l ${address.user} ${address.host}`,
  ].join(" ");
}

/** The machine a Herdr entry was added for by the mod; null for one added by hand.
 *  @param {{ via?: boolean, target?: string }} entry */
export const ownerUuid = (entry) =>
  (entry.via && MARK.exec(entry.target ?? "")?.[1].toLowerCase()) || null;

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
