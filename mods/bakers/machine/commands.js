// machine/commands: writing a machine's fields, and the command that signs this computer in to the
// private network. No bakers tool writes the fields, so that goes through `bakers dropsh update`,
// the one deviation from "writes use bakers tools" (docs/architecture.md).
import { run } from "../core/cli.js";
import { distinctLogins } from "./network.js";

/** The server's name of each field. @type {Record<string, string>} */
const FIELDS = {
  name: "name",
  max: "max_parallel",
  sshUser: "ssh_user",
  privateNetwork: "vpn_opt_in",
};

/**
 * The command that joins the private network. bakers finds the login server itself, unless the
 * user's workspaces have different ones: then it needs to be told whose.
 * @param {{ uuid: string, login: string }[] | null} logins the workspaces with a login server
 * @param {string | null} workspace the workspace meant
 */
export function signInArgs(logins, workspace) {
  const several = distinctLogins((logins ?? []).map((l) => l.login)).length > 1;
  const named = several && (logins ?? []).some((l) => l.uuid === workspace);
  return ["bakers", "tailscale", "up", ...(named && workspace ? ["--workspace", workspace] : [])];
}

/** @param {string} uuid @param {string} field a key of FIELDS @param {unknown} value */
export const setField = (uuid, field, value) =>
  run(
    [
      "dropsh",
      "update",
      `bb_machine/bb_machine/${uuid}`,
      "--json",
      `${FIELDS[field]}=${JSON.stringify(value)}`,
    ],
    `machine ${field}`,
  );
