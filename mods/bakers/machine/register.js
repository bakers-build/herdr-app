// machine/register: what the machine module contributes to the registry: its list in the overlay,
// its detail and the window task that gives Herdr the machines.
import { define } from "../core/registry.js";
import { connectionTo, getMachines } from "./state.js";
import { syncOnce } from "./sync.js";
import MachineDetail from "./view/detail.js";

export function register() {
  define("window.task", "machine.sync", { every: 1000, run: syncOnce });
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
