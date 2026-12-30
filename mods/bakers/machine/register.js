// machine/register: what the machine module contributes to the registry: its list in the overlay,
// its detail, and adding a machine to Herdr: the window tasks, the action, the question about the
// ssh config and cmd-K's row for it.
import { define } from "../core/registry.js";
import { includeForm } from "./form/include.js";
import { includeRows } from "./presenter/add.js";
import { connectionTo, getMachines } from "./state.js";
import { follow, request, serveAdds } from "./store.js";
import MachineDetail from "./view/detail.js";

export function register() {
  define("window.task", "machine.follow", { every: 1000, run: follow });
  define("window.task", "machine.adds", { every: 1000, run: serveAdds });
  define("action", "machine.add", { run: request });
  define("form", "machine-include", { build: includeForm });
  define("palette.rows", "machine.include", { rows: includeRows });
  define("route", "machine.detail", { view: MachineDetail }); // drawn by shell.manage
  define("manage.section", "machines", {
    order: 1,
    label: "Machines",
    route: "machine.detail",
    rows: () =>
      getMachines().machines.map((m) => ({
        id: m.uuid,
        label: m.name,
        note: connectionTo(m.uuid)?.text ?? "",
      })),
    state: () => {
      const { updated, error } = getMachines();
      return { loaded: updated !== null, error };
    },
  });
}
