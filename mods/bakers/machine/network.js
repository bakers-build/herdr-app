// machine/network: this computer in the private network, as tailscale tells it: joined or why not,
// the peers it is shown and their SSH host keys, the known-hosts file those keys go to, and what this
// computer's ssh knows. Only programs here are asked; nothing is dialled or changed.
import { exec, window } from "herdr";

/**
 * @typedef {{ names: string[], ips: string[], online: boolean, keys: string[] }} Peer
 *   names: the first label and the whole of its DNS name, lower case
 * @typedef {"joined" | "signed-out" | "waiting" | "other" | "none" | "missing" | "unknown"} NetworkState
 * @typedef {{ state: NetworkState, reason: string | null, login: string | null, several: boolean,
 *   noCommand: boolean, self: Peer | null, peers: Peer[] }} Network
 *   reason: why it is not joined; login: the login server it is signed in to; several: the user's
 *   workspaces name more than one; noCommand: only the Mac app's own program answered, so nothing
 *   that needs the terminal command `tailscale` can run; none: signed out, and no workspace has a private network
 */

const TIMEOUT = 5000;
/** The Tailscale app on a Mac holds the command as well, also when none is on the PATH. Started
 *  outside a terminal it would open its window without the variable. */
const APP = ["TAILSCALE_BE_CLI=1", "/Applications/Tailscale.app/Contents/MacOS/Tailscale"];
const NEEDS_COMMAND =
  "Joining needs the terminal command `tailscale`: install it from the Tailscale app's settings";
const KEY = /^[a-z0-9@.-]+ [A-Za-z0-9+/=]+$/;
const LINE =
  /^bakers-([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}) ([a-z0-9@.-]+ [A-Za-z0-9+/=]+)$/;

/** @param {any} name a DNS name or host */
const hostName = (name) =>
  String(name ?? "")
    .toLowerCase()
    .replace(/\.$/, "");
/** @param {any} url */
const server = (url) =>
  String(url ?? "")
    .toLowerCase()
    .replace(/\/+$/, "");

/** @param {any} p a peer of `tailscale status --json` @returns {Peer} */
function toPeer(p) {
  const name = hostName(p.DNSName);
  return {
    names: name ? [...new Set([name.split(".")[0], name])] : [],
    ips: p.TailscaleIPs ?? [],
    online: Boolean(p.Online),
    keys: (p.sshHostKeys ?? []).filter((/** @type {any} */ k) => KEY.test(String(k))),
  };
}

/** @param {NetworkState} state @param {string | null} reason @param {Partial<Network>} [more] @returns {Network} */
const network = (state, reason, more = {}) => ({
  state,
  reason,
  login: null,
  several: false,
  noCommand: false,
  self: null,
  peers: [],
  ...more,
});

/** @param {string} words */
const silent = (words) => network("unknown", `tailscale does not answer: ${words}`);

/** The login servers, each once. @param {string[] | null} logins */
export const distinctLogins = (logins) => [...new Set((logins ?? []).map(server))];

/**
 * @param {any} status `tailscale status --json` @param {any} prefs `tailscale debug prefs`, null unread
 * @param {string[] | null} logins the workspaces' login servers; null when they could not be read
 * @param {boolean} [noCommand] as in Network
 * @returns {Network}
 */
export function networkOf(status, prefs, logins, noCommand = false) {
  const servers = distinctLogins(logins);
  const more = {
    login: prefs?.ControlURL ? server(prefs.ControlURL) : null,
    several: servers.length > 1,
    noCommand,
    self: status.Self ? toPeer(status.Self) : null,
    peers: Object.values(status.Peer ?? {}).map(toPeer),
  };
  switch (status.BackendState) {
    case "Running":
      // an address set by hand may be in a network of the user's own
      if (!more.login || !servers.length || servers.includes(more.login))
        return network("joined", null, more);
      return network(
        "other",
        `This computer is signed in to another network, ${more.login}. ${noCommand ? NEEDS_COMMAND : "Run `tailscale logout` first"}`,
        more,
      );
    case "NeedsLogin":
    case "Stopped":
      return logins && !servers.length
        ? network("none", "None of your workspaces has a private network", more)
        : network(
            "signed-out",
            `This computer is not in the private network${noCommand ? `. ${NEEDS_COMMAND}` : ""}`,
            more,
          );
    case "NeedsMachineAuth":
      return network("waiting", "This computer waits to be admitted to the private network", more);
    default:
      return { ...silent(`its state is ${status.BackendState ?? "not known"}`), ...more };
  }
}

function missing() {
  const how =
    window()?.platform === "linux"
      ? "Install it: curl -fsSL https://tailscale.com/install.sh | sh"
      : "Install it from https://tailscale.com/download";
  return network("missing", `tailscale is not installed. ${how}`);
}

/** @param {string} text */
function json(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** What tailscale says, asked through a program; status: why not, when it did not run to its end.
 *  @param {string} program @param {string[]} [first] its arguments before tailscale's */
async function ask(program, first = []) {
  /** @param {string[]} args */
  const run = (args) => exec(program, [...first, ...args], { timeout: TIMEOUT });
  const [status, prefs] = await Promise.all([
    run(["status", "--json"]).catch((e) => String(e?.message ?? e)),
    run(["debug", "prefs"]).catch(() => null),
  ]);
  // it could not start, or it did and did not end in time
  const absent = typeof status === "string" ? !/time/i.test(status) : status.code === 127;
  return { status, prefs, absent };
}

/** This computer in the private network now. @param {string[] | null} logins as for networkOf
 *  @returns {Promise<Network>} */
export async function readNetwork(logins) {
  let said = await ask("tailscale");
  const noCommand = said.absent && window()?.platform === "macos";
  if (noCommand) said = await ask("/usr/bin/env", APP);
  if (said.absent) return missing();
  const { status, prefs } = said;
  if (typeof status === "string") return silent(status);
  const read = json(status.stdout);
  if (!read?.BackendState)
    return silent(status.stderr.trim().split("\n")[0] || `it ended with ${status.code}`);
  return networkOf(read, prefs ? json(prefs.stdout) : null, logins, noCommand);
}

/** Whether this computer's ssh knows the option KnownHostsCommand (OpenSSH 8.5 and later); an older
 *  one refuses a command that has it. */
export async function sshHasHostsCommand() {
  const r = await exec("ssh", ["-V"], { timeout: TIMEOUT }).catch(() => null);
  const m = /OpenSSH_(?:for_Windows_)?(\d+)\.(\d+)/.exec(`${r?.stderr} ${r?.stdout}`);
  return m !== null && Number(m[1]) + Number(m[2]) / 100 >= 8.05;
}

/** @param {Peer} p @param {string} host */
const isAt = (p, host) => p.names.includes(hostName(host)) || p.ips.includes(host);

/** The peer at an address. @param {Network} network @param {string} host @returns {Peer | null} */
export const peerOf = (network, host) => network.peers.find((p) => isAt(p, host)) ?? null;

/** Whether an address is this computer's. @param {Network} network @param {string} host */
export const isSelf = (network, host) => network.self !== null && isAt(network.self, host);

/**
 * The host keys to accept: the reported ones, unless none of the known ones is among them.
 * @param {string[]} known @param {string[]} reported @returns {string[] | "changed"}
 */
export function mergeKeys(known, reported) {
  if (!reported.length) return known;
  if (known.length && !known.some((k) => reported.includes(k))) return "changed";
  return reported;
}

/** The host keys by machine uuid in the known-hosts file; lines that are not the mod's are dropped.
 *  @param {string | null} text @returns {Map<string, string[]>} */
export function knownHosts(text) {
  /** @type {Map<string, string[]>} */
  const out = new Map();
  for (const line of (text ?? "").split("\n")) {
    const m = LINE.exec(line);
    if (m) out.set(m[1], [...(out.get(m[1]) ?? []), m[2]]);
  }
  return out;
}

/** @param {Map<string, string[]>} map */
export const knownHostsText = (map) =>
  [...map]
    .flatMap(([uuid, keys]) => keys.map((k) => `bakers-${uuid} ${k}\n`))
    .sort()
    .join("");
