// machine/presenter/network: this computer in the private network, in words, and whether signing in
// helps. The overlay and the ticket offer the same sign-in (action machine.signin).
import { distinctLogins } from "../network.js";
import { getMachines } from "../state.js";

/** Whether the sign-in to the private network can connect this computer: without the command
 *  tailscale, or without any private network, it cannot. */
export function canJoin() {
  const { network } = getMachines();
  return network !== null && !network.noCommand && ["signed-out", "other"].includes(network.state);
}

/** @returns {{ text: string, reason: string | null, join: boolean } | null} null until it was read */
export function networkLine() {
  const { network } = getMachines();
  if (!network) return null;
  return {
    text: network.state === "joined" ? "In the private network" : (network.reason ?? "Not known"),
    reason: network.reason,
    join: canJoin(),
  };
}

/** The workspaces to choose from for the sign-in; none when there is nothing to choose. */
export function joinChoices() {
  const logins = getMachines().logins ?? [];
  return distinctLogins(logins.map((l) => l.login)).length > 1 ? logins : [];
}
