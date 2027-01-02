// ticket/view/run: the run area's header (the layout block "run-header" over the run's terminal
// block, hidden without a shell beside the run): the tab bar (the agent's run, then the ticket's shells, each shell with a close), the
// address and machine of the shown tab, Execute (a shell beside the run) and Large (the shown
// terminal in an overlay). A click calls herdr, then syncs the layout. Close ends a shell,
// never the run. It only reads while it renders.
import { layout, terminals } from "herdr";
import { syncAreas } from "../../core/areas.js";
import { findNode, machineOf } from "../../core/herdr.js";
import { runHeader } from "../components/run-header.js";
import { closeShell, selectTab, shells, shownShell, tabKey } from "../exec.js";
import { getStore } from "../store.js";
import { selectedTicket } from "../tabs.js";
import { execute, large, runTerminal, TERMINAL } from "../terminal.js";

/** Shows the run, or the shell with this key. @param {string} id @param {string | null} key */
const choose = (id, key) => () => {
  selectTab(id, key);
  syncAreas();
};

/** The tab of a shell, which carries its close. @param {string} id @param {any} shell @param {number} i
 *  @param {string | null} shown the key of the shown one */
function shellTab(id, shell, i, shown) {
  const key = tabKey(shell);
  return {
    id: `run-tab-${key}`,
    label: `Shell ${i + 1}`,
    on: shown === key,
    choose: choose(id, key),
    close: {
      id: `run-close-${key}`,
      onClose: () => {
        closeShell(id, shell);
        syncAreas();
      },
    },
  };
}

export default class RunHeader {
  render() {
    /** @type {string | undefined} */
    const address = findNode(layout(), TERMINAL)?.content?.terminal;
    /** @type {any} the terminal, or just its address while terminals() catches up */
    const term = address ? (terminals().find((x) => x.address === address) ?? { address }) : null;
    const n = term?.labels?.["bakers.run"];
    const id = /** @type {string} */ (selectedTicket());
    const mine = id && term ? shells(id) : [];
    const shown = id && term ? shownShell(id) : null;
    const shownKey = shown ? tabKey(shown) : null;
    const showing = shown ?? term;
    const run = id ? runTerminal(id, getStore().byId(id)?.uuid) : undefined;
    const agent = {
      id: "run-tab-agent",
      label: n ? `Run ${n}` : "Run",
      on: !shown,
      choose: choose(id, null),
    };
    return runHeader({
      tabs: term ? [agent, ...mine.map((shell, i) => shellTab(id, shell, i, shownKey))] : [],
      address: term ? (showing?.address ?? "") : null,
      machine: term ? (machineOf(showing) ?? "") : "",
      onExecute: run?.cwd ? () => void execute(id) : null,
      onLarge: run ? () => large(id) : null,
    });
  }
}
