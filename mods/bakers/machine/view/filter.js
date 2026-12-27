// machine/view/filter (route machine.filter): the Machines filter of the Tickets list, a popup from
// its control in the filter bar. Enter or a click chooses or unchooses a machine and keeps the popup
// open, All machines clears the choice and closes it. It only chooses (shared bakers.machines) and
// draws what the window loaded: a popup's tasks end when it closes.
import { PopupList } from "../../ui/components/menu.js";
import { machineRows } from "../presenter/filter.js";
import { getMachines, setMachineChoice, toggleMachine } from "../state.js";

export default class MachineFilter extends PopupList {
  width = 300;

  items() {
    const { machines, updated, error } = getMachines();
    const rows = machineRows().map((r) => ({
      ...r,
      choose: (/** @type {any} */ cx) => {
        if (r.machine) toggleMachine(r.machine);
        else {
          setMachineChoice([]);
          this.close();
        }
        cx?.notify?.();
      },
    }));
    if (machines.length) return rows;
    const label = error
      ? `Machines could not be loaded: ${error?.message ?? error}`
      : updated === null
        ? "Loading machines…"
        : "No readable machines";
    return [...rows, { key: "empty", label, disabled: true }];
  }
}
