// machine/network: this computer in the private network, as tailscale tells it: joined or why not,
// and under which addresses. Only programs here are asked; nothing is dialled or changed.
import { exec, window } from "herdr";

/**
 * @typedef {"joined" | "signed-out" | "waiting" | "other" | "none" | "missing" | "unknown"} NetworkState
 * @typedef {{ state: NetworkState, reason: string | null, noCommand: boolean,
 *   self: { names: string[], ips: string[] } | null }} Network
 *   reason: why it is not joined; noCommand: only the Mac app's own program answered, so nothing
 *   that needs the terminal command `tailscale` can run; self: this computer, its DNS name's first
 *   label and the whole, lower case; none: signed out, and no workspace has a private network
 */

const TIMEOUT = 5000;
/** The Tailscale app on a Mac holds the command as well, also when none is on the PATH. Started
 *  outside a terminal it would open its window without the variable. */
const APP = ["TAILSCALE_BE_CLI=1", "/Applications/Tailscale.app/Contents/MacOS/Tailscale"];
const NEEDS_COMMAND =
  "Joining needs the terminal command `tailscale`: install it from the Tailscale app's settings";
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

/** @param {any} self Self of `tailscale status --json` */
function toSelf(self) {
  const name = hostName(self.DNSName);
  return { names: name ? [name.split(".")[0], name] : [], ips: self.TailscaleIPs ?? [] };
}

/** @param {NetworkState} state @param {string | null} reason @param {Partial<Network>} [more] @returns {Network} */
const network = (state, reason, more = {}) => ({
  state,
  reason,
  noCommand: false,
  self: null,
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
  const login = prefs?.ControlURL ? server(prefs.ControlURL) : null;
  const more = { noCommand, self: status.Self ? toSelf(status.Self) : null };
  switch (status.BackendState) {
    case "Running":
      // an address set by hand may be in a network of the user's own
      if (!login || !servers.length || servers.includes(login))
        return network("joined", null, more);
      return network(
        "other",
        `This computer is signed in to another network, ${login}. ${noCommand ? NEEDS_COMMAND : "Run `tailscale logout` first"}`,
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
  const absent =
    typeof status === "string" ? !/took longer than/.test(status) : status.code === 127;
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

/** Whether an address is this computer's. @param {Network} network @param {string} host */
export const isSelf = ({ self }, host) =>
  self !== null && (self.names.includes(hostName(host)) || self.ips.includes(host));

/** tailscale's own range of addresses. */
const TAILSCALE_IP = /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d+\.\d+$/;

/** Whether an address belongs to the private network, joined or not: bakers names a machine there
 *  bb-…; else this computer's own domain there or the IP tells. @param {Network | null} network
 *  @param {string} host */
export function inNetwork(network, host) {
  const name = hostName(host);
  // in another network that domain is the other one's
  const own = network?.state === "other" ? "" : (network?.self?.names[1] ?? "");
  const domain = own.replace(/^[^.]*/, "");
  return (
    name.startsWith("bb-") || (domain !== "" && name.endsWith(domain)) || TAILSCALE_IP.test(name)
  );
}
