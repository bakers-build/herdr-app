// ticket/terminal: a ticket's live run terminal and where it stands. The herdr-core runner addon
// labels run terminals bakers.ticket=<identifier> (and bakers.run); labels match case-sensitively, by
// identifier or UUID. Only a live terminal counts, on this computer (t12) or on a machine Herdr is
// connected to (vps/t7). The area ticket.run (core/areas.js writes it) is the panel's child "run": a
// header above the stack "run-stack" with the run ("run-terminal") and one block per Execute shell of
// the ticket (ticket/exec), one of them shown.
import { notify } from "herdr";
import { focusTerminal, isRefused, syncAreas } from "../core/areas.js";
import { front } from "../core/front.js";
import { standing } from "../core/keyboard.js";
import { openTerminal } from "../core/router.js";
import { openObject, showSide, sideShows } from "../core/side.js";
import { herdrHas } from "../machine/state.js";
import { activeRun } from "../run/model.js";
import { firstOf, liveTerminals } from "../run/state.js";
import { childId, selectTab, shells, shownShell, startShell } from "./exec.js";
import { getStore } from "./store.js";
import { openTicket, selectedTicket } from "./tabs.js";

// The layout ids, stored in layout files: never rename them.
const RUN = "run";
export const TERMINAL = "run-terminal";

/** All live run terminals of a ticket. @param {string} id identifier @param {string} [uuid] */
export const ticketTerminals = (id, uuid) => liveTerminals("bakers.ticket", [id, uuid]);

/** The ticket's live run terminal. One that waits comes first, so the header's machine, Show agent
 *  and the run area are about the agent that needs you.
 *  @param {string} id identifier @param {string} [uuid] */
export const runTerminal = (id, uuid) => firstOf(ticketTerminals(id, uuid));

const NO_TERMINAL = "No live run terminal";
/** The executor whose terminals are Herdr's. */
const EXECUTOR = "herdr-core";

/**
 * Why "Show agent" cannot show the run, or null when it can.
 * @param {{ runs: any[], claim_machine: string | null }} ticket @param {any} terminal
 */
export function runReason(ticket, terminal) {
  if (terminal) return null;
  const active = activeRun(ticket.runs);
  // Before the machine: connecting it would not bring this terminal here.
  if (active?.executor && active.executor !== EXECUTOR)
    return `The run's terminal is in ${active.executor}, not in Herdr`;
  const m = ticket.claim_machine;
  if (active && m && !herdrHas(m)) return `The run is on ${m}, which Herdr is not connected to`;
  return NO_TERMINAL;
}

/** @param {string} id identifier */
const liveRun = (id) => runTerminal(id, getStore().byId(id)?.uuid);

const AREA = "ticket.run";
/** The run's terminal, then the ticket's shells, oldest first. @param {string} id @param {any} live */
const kidsOf = (id, live) => [
  { id: TERMINAL, terminal: live.address },
  ...shells(id).map((s) => ({ id: childId(s.address), terminal: s.address })),
];
/** Whether Herdr refused to show the ticket's live run, so that another ticket's may stand there.
 *  @param {string} id identifier */
export function runRefused(id) {
  const live = liveRun(id);
  return live !== undefined && isRefused(AREA, kidsOf(id, live));
}
/** The panel's child of the tab Run: the live terminal, else the view with the runs. @param {string} id */
export const runChild = (id) => (liveRun(id) && !runRefused(id) ? RUN : "side");

/** The run's place in the panel: the selected ticket's live run, then its shells, oldest first. A
 *  ticket without a live run leaves the area as it is; its tab then shows the earlier runs. */
export const runArea = () => ({
  label: "Run area",
  stack: "run-stack",
  parent: "panel-body",
  column: () => ({
    id: RUN,
    type: "column",
    children: [
      {
        id: "run-header",
        type: "block",
        size: { px: 32 },
        resizable: false,
        content: { mod: "bakers", props: { view: "ticket.run" } },
      },
    ],
  }),
  // it has something to say only with a shell beside the run
  header: {
    id: "run-header",
    shown: () => {
      const id = selectedTicket();
      return id !== null && shells(id).length > 0;
    },
  },
  want: () => {
    const id = selectedTicket();
    const live = id ? liveRun(id) : null;
    if (!id || !live) return null;
    const shown = shownShell(id);
    return {
      kids: kidsOf(id, live),
      active: shown ? childId(shown.address) : TERMINAL,
      visible: sideShows(RUN),
    };
  },
});

/** Show agent from anywhere: opens the ticket on its run, also when the side was hidden, switches
 *  the run to the agent's tab and gives it the keyboard once it shows. @param {string} id */
export function showAgent(id) {
  const live = liveRun(id);
  openTicket(id, { keyboard: !live });
  selectTab(id, null);
  showSide("ticket", "run");
  if (live) focusTerminal(live.address);
}

/** What the user is on: what is in front, the active tab of Herdr's, the selected ticket and the open object. */
const place = () => {
  const open = openObject();
  return JSON.stringify([front(), standing().tab, selectedTicket(), open?.kind, open?.id]);
};

/** Execute: a shell in the folder of the ticket's live run, beside it in the tab Run. The ticket then opens
 *  there, also when another one was open; not when the user went elsewhere since.
 *  @param {string} id */
export async function execute(id) {
  const run = liveRun(id);
  if (!run?.cwd)
    return notify({
      title: "Execute failed",
      body: run ? "Herdr does not tell the folder of its run" : NO_TERMINAL,
      level: "error",
    });
  const before = place();
  const started = await startShell(id, run);
  const there = front() === "ticket" && selectedTicket() === id;
  if (started && (there || place() === before)) {
    if (!there) openTicket(id, { as: "same" });
    showSide("ticket", "run");
  }
  syncAreas();
}

/** Large: what the tab Run shows, the run or one of its shells, in the overlay. @param {string} id */
export const large = (id) => openRun(id, shownShell(id)?.address);

/** Shows the ticket's live run terminal in the overlay, or another one of the ticket's (a shell, or that of
 *  a certain run). @param {string} id @param {string} [address]
 *  @param {import("../core/keyboard.js").Origin | null} [from] the list it is opened in */
export function openRun(id, address, from = null) {
  const terminal = address ?? liveRun(id)?.address;
  if (!terminal) return;
  openTerminal(
    "ticket.run-bar",
    { ticket: id, ...(address ? { terminal: address } : {}) },
    terminal,
    from,
  );
}
