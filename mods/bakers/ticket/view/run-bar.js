// ticket/view/run-bar (route ticket.run-bar): the bar above a run's terminal in the overlay: which
// ticket and run it is and where, Send Esc, and Close, which ends only the overlay. It lives as long as the
// overlay, so it holds Esc for it.
import { props, terminals } from "herdr";
import { holdEscape, releaseEscape } from "../../core/escape.js";
import { machineOf } from "../../core/herdr.js";
import { terminalBar } from "../../ui/components/terminal-bar.js";
import { getStore } from "../store.js";
import { runTerminal } from "../terminal.js";

export default class RunBar {
  /** @type {string} */
  overlay = "";
  /** The terminal below: later the ticket may have another one. @type {string | null} */
  address = null;

  /** @param {unknown} _props @param {import("gpui-kit").AsyncContext} cx */
  init(_props, cx) {
    const { ticket: id, terminal, overlay } = props();
    this.overlay = overlay;
    this.address = terminal ?? runTerminal(id, getStore().byId(id)?.uuid)?.address ?? null;
    holdEscape(cx, overlay);
  }

  /** @param {import("gpui-kit").AsyncContext} cx */
  close(cx) {
    releaseEscape(cx, this.overlay);
  }

  render() {
    const { ticket: id } = props();
    const record = getStore().byId(id);
    const row = record ? getStore().row(record) : null;
    const terminal = terminals().find((t) => t.address === this.address);
    const run = terminal?.labels?.["bakers.run"];
    return terminalBar({
      name: "run",
      title: row ? `${id} ${row.title}` : String(id),
      where: terminal
        ? [run ? `Run ${run}` : null, machineOf(terminal)].filter(Boolean).join(" · ")
        : null,
      goesOn: terminal?.labels?.["bakers.exec"] ? "the shell goes on" : "the run goes on",
      terminal: this.address,
    });
  }
}
