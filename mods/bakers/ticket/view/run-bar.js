// ticket/view/run-bar (route ticket.run-bar): the bar above a run's terminal in the overlay: which
// ticket and run it is and where, and Close, which ends only the overlay.
import { props, terminals } from "herdr";
import { machineOf } from "../../core/herdr.js";
import { terminalBar } from "../../ui/components/terminal-bar.js";
import { getStore } from "../store.js";
import { runTerminal } from "../terminal.js";

export default class RunBar {
  render() {
    const { ticket: id, terminal: address } = props();
    const record = getStore().byId(id);
    const row = record ? getStore().row(record) : null;
    const terminal = address
      ? terminals().find((t) => t.address === address)
      : runTerminal(id, row?.uuid);
    const run = terminal?.labels?.["bakers.run"];
    return terminalBar({
      name: "run",
      title: row ? `${id} ${row.title}` : String(id),
      where: terminal
        ? [run ? `Run ${run}` : null, machineOf(terminal)].filter(Boolean).join(" · ")
        : null,
    });
  }
}
