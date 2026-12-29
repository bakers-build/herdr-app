// machine/repository: reading the bakers machines through JSON:API (bb_machine). No sparse
// fieldset: an unknown field name would refuse the whole read.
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
