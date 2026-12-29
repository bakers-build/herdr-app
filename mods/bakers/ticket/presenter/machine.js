// ticket/presenter/machine: the machine a ticket's run is on, said while Herdr does not reach it.
import { canJoin } from "../../machine/presenter/network.js";
import { workspaceOf } from "../../project/state.js";
import { runMachine } from "../terminal.js";

/**
 * @param {{ runs: any[], claim_machine: string | null, project?: string | null }} ticket
 * @param {any} terminal the run's, when Herdr shows it
 * @returns {{ text: string, reason: string, join: boolean, workspace: string | null } | null}
 *   null when there is nothing to say; join: signing in to the private network may connect it;
 *   workspace: whose network that is
 */
export function machineLine(ticket, terminal) {
  const m = terminal ? null : runMachine(ticket);
  if (!m || m.state === "connected") return null;
  return {
    text: `Runs on ${m.name}, ${m.state === "connecting" ? "connecting" : "not reachable"}`,
    reason: m.reason ?? "",
    // no sign-in gives a machine an address or makes it one of yours
    join: m.state === "unreachable" && canJoin(m.address),
    workspace: workspaceOf(ticket.project),
  };
}
