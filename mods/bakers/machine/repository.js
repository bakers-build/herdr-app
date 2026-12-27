// machine/repository: reading the bakers machines (bb_machine) and the login servers of the
// workspaces' private networks (bb_workspace) through JSON:API. No sparse fieldset and no filter on
// a field an older server may not have: an unknown field name would refuse the whole read.
import { search } from "../core/api.js";
import { toMachine } from "./model.js";

/** Every machine the user sees, also those without a runner. */
export async function listMachines() {
  const rows = await search("bb_machine", "bb_machine", {
    include: ["owner_user_id"],
    sort: "id",
    limit: 50,
    all: true,
  });
  return rows.map(toMachine);
}

/** The workspaces that name a login server of a private network.
 *  @returns {Promise<{ uuid: string, name: string, login: string }[]>} */
export async function listLogins() {
  const rows = await search("bb_workspace", "bb_workspace", { sort: "id", limit: 50, all: true });
  return rows
    .filter((w) => w.vpn_login_server)
    .map((w) => ({ uuid: w.id, name: w.name ?? w.id, login: String(w.vpn_login_server) }));
}
