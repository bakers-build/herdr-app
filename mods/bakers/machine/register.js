// machine/register: what the machine module contributes to the registry: its list in the overlay
// and its detail, the popup of the Tickets list's Machines filter, the window task that keeps Herdr's machines like the bakers machines, and what
// the user can ask of it.
import { define } from "../core/registry.js";
import { connectionTo, getMachines } from "./state.js";
import { connectAgain, signIn, tick } from "./sync.js";
import MachineDetail from "./view/detail.js";
import MachineFilter from "./view/filter.js";

export function register() {
  define("window.task", "machine.sync", { every: 1000, run: () => tick() });
  define("action", "machine.connect", { run: connectAgain });
  define("action", "machine.signin", { run: signIn });
  define("route", "machine.detail", { view: MachineDetail }); // drawn by shell.manage
  define("route", "machine.filter", { view: MachineFilter, open: { kind: "popup", width: 300 } });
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
