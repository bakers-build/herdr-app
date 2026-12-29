// ticket/terminal: a ticket's live run terminal and the run area in the panel. The herdr-core
// runner addon labels run terminals bakers.ticket=<identifier> (and bakers.run); labels match
// case-sensitively, by identifier or UUID. Only a live terminal counts, on this computer (t12) or
// on a machine Herdr is connected to (vps/t7). The run area (column "run" below the panel's stack
// "panel-body") shows the selected ticket's terminal as a layout block, so Herdr never takes it
// over and nothing ends or relabels the run. Below its header, the stack "run-stack" holds the run
// ("run-terminal") and one block per Execute shell of the ticket (ticket/exec), one of them shown.
import { layout, machines, notify, run, setShared, shared, terminals } from "herdr";
import {
  findNode,
  hidePanel,
  lastShown,
  setLayout,
  showPanel,
  withNode,
  withoutNode,
} from "../core/herdr.js";
import { ownerUuid, parseAddress } from "../machine/state.js";
import { getRunners } from "../runner/store.js";
import { childId, selectTab, shells, shownShell } from "./exec.js";
import { activeRun } from "./rules.js";
import { getStore } from "./store.js";
import { selectTicket, selectedTicket } from "./tabs.js";

// The layout ids, stored in layout files: never rename them.
export const PANEL = "panel";
export const PANEL_BODY = "panel-body";
export const RUN = "run";
const HEADER = "run-header";
export const TERMINAL = "run-terminal";
export const STACK = "run-stack";

/** @param {string} id identifier @param {string} [uuid] */
export function runTerminal(id, uuid) {
  return terminals().find((t) => {
    const v = t?.labels?.["bakers.ticket"];
    return t.state === "live" && v != null && (v === id || (uuid && v === uuid));
  });
}

export const NO_TERMINAL = "No live run terminal";
/** The executor whose terminals are Herdr's. */
export const EXECUTOR = "herdr-core";

/**
 * The machine the active run is on, and whether Herdr reaches it: that of the runner the run
 * started on; when that runner is not readable, the one claim_machine names, if only one fits.
 * @param {{ runs: any[], claim_machine: string | null }} ticket
 * @returns {{ name: string, state: "connected" | "connecting" | "unreachable" | "unknown",
 *   reason: string | null, user: string | null, address?: string | null } | null}
 *   null without an active run, or while nothing is known of its machine; user: whom Herdr is
 *   signed in as, when the machine_id that user should see is not there; address: the machine's in
 *   bakers, while it is not reachable
 */
export function runMachine(ticket) {
  const run = activeRun(ticket.runs);
  const { updated, machines: all, machine, runner, connection, entries } = getRunners();
  if (!run || updated === null) return null;
  let m = machine(runner(run.runner)?.machine);
  const claimed = ticket.claim_machine;
  if (!m) {
    if (!claimed) return null;
    const n = claimed.toLowerCase();
    const fits = all.filter((x) => x.name.toLowerCase() === n || x.hostKey.toLowerCase() === n);
    if (fits.length !== 1) {
      if (machines().some((x) => x.name === claimed)) return null;
      const reason = fits.length
        ? `${fits.length} of your bakers machines have this name`
        : "It is not among your bakers machines";
      return { name: claimed, state: "unknown", reason, user: null };
    }
    m = fits[0];
  }
  const c = connection(m.uuid);
  if (!c) return null;
  if (c.state === "no-address")
    return {
      name: m.name,
      state: "unknown",
      reason: "It has no SSH address in bakers",
      user: null,
    };
  if (c.state === "connected") {
    const own = entries.some((e) => e.name === c.herdr && ownerUuid(e) === m.uuid);
    const user = own && !c.verified && !c.reason ? (parseAddress(m.address)?.user ?? null) : null;
    return { name: m.name, state: "connected", reason: null, user };
  }
  const state = c.state === "connecting" ? "connecting" : "unreachable";
  return { name: m.name, state, reason: c.reason, user: null, address: m.address };
}

/**
 * Why "Show agent" cannot show the run, or null when it can.
 * @param {{ runs: any[], claim_machine: string | null }} ticket @param {any} terminal
 */
export function runReason(ticket, terminal) {
  if (terminal) return null;
  // Before the machine: connecting it would not bring this terminal here.
  const active = activeRun(ticket.runs);
  if (active?.executor && active.executor !== EXECUTOR)
    return `The run's terminal is in ${active.executor}, not in Herdr`;
  const m = runMachine(ticket);
  if (m?.user)
    return `Herdr is signed in to ${m.name} as ${m.user}, not as the user its runs belong to. Its owner can change SSH user in Manage bakers`;
  if (m?.state === "connecting") return `The run is on ${m.name}, which Herdr is connecting to`;
  if (m && m.state !== "connected")
    return `The run is on ${m.name}, which is not reachable${m.reason ? `: ${m.reason}` : ""}`;
  // until the bakers machines were read, Herdr's own names tell
  const claimed = ticket.claim_machine;
  if (!m && active && claimed && !machines().some((x) => x.name === claimed))
    return `The run is on ${claimed}, which Herdr is not connected to`;
  return NO_TERMINAL;
}

/** The last layout write, so a layout() that shows it late does not get it twice. */
/** @type {{ key: string, at: number } | null} */
let last = null;
/** The tree being written: no second one starts before Herdr answered, so an older one never
 *  lands last. */
/** @type {{ at: number } | null} */
let pending = null;
/** What was wanted (wantKey) when the tree could not be written: not tried again until something
 *  else is wanted or Show agent asks. */
/** @type {string | null} */
let failed = null;

// setLayout answers within 3 s; a copy that closed meanwhile (a popup) never gets the answer.
const GIVE_UP = 3500;

export function _resetForTests() {
  last = null;
  pending = null;
  failed = null;
}

/** @param {string} cmd @param {any} args @param {number} now */
function write(cmd, args, now) {
  const key = JSON.stringify([cmd, args]);
  if (last && last.key === key && now - last.at < 2000) return;
  last = { key, at: now };
  run(cmd, args);
}

/** What the run area should show, whatever the rest of the tree looks like.
 *  @param {string | null} id identifier @param {{ kids: any[] } | null} stack */
const wantKey = (id, stack) => JSON.stringify(stack ? [id, stack.kids] : null);

/** The tree could not be written: says why and drops the ticket's focus request.
 *  @param {string} key @param {string | null} id identifier @param {string} reason */
function refused(key, id, reason) {
  failed = key;
  const ask = /** @type {{ id: string } | null} */ (shared("bakers.runFocus"));
  if (ask && ask.id === id) setShared("bakers.runFocus", null);
  notify({ title: "Run area not updated", body: reason, level: "error" });
}

/** Writes the tree, then syncs again: the selection may have moved meanwhile, and a refused
 *  write may have left the wrong terminal. The tree is a copy from before: a panel hidden
 *  meanwhile is hidden again, and one put on another child meanwhile goes back to it. @param {any} tree @param {string} key
 *  @param {string | null} id identifier @param {number} now */
async function writeTree(tree, key, id, now) {
  const mine = { at: now };
  pending = mine;
  const reason = await setLayout(tree);
  if (pending !== mine) return; // given up, another write took over
  pending = null;
  if (reason === null) last = { key, at: Date.now() };
  else refused(key, id, reason);
  const asked = lastShown();
  if (Number(shared("bakers.panelHiddenAt") ?? 0) >= now) hidePanel();
  else if (asked && asked.at >= now && asked.child !== "ticket") showPanel(asked.child);
  syncRun();
}

/** The live run of the selected ticket, or null. */
function selectedRun() {
  const id = selectedTicket();
  return id ? (runTerminal(id, getStore().byId(id)?.uuid) ?? null) : null;
}

/**
 * What the run stack should hold for the selected ticket's run: its children (the run, then the
 * ticket's shells, oldest first) and the shown one.
 * @param {string} id identifier @param {any} want the run terminal
 * @returns {{ kids: { id: string, terminal: string }[], active: string }}
 */
function wanted(id, want) {
  const kids = [
    { id: TERMINAL, terminal: want.address },
    ...shells(id).map((s) => ({ id: childId(s.address), terminal: s.address })),
  ];
  const shown = shownShell(id);
  return { kids, active: shown ? childId(shown.address) : TERMINAL };
}

/** Whether the stack holds these children, in this order. @param {any} stack
 *  @param {{ id: string, terminal: string }[]} kids */
function holds(stack, kids) {
  const have = stack?.type === "stack" ? (stack.children ?? []) : [];
  return (
    have.length === kids.length &&
    kids.every((k, i) => have[i].id === k.id && have[i].content?.terminal === k.terminal)
  );
}

/**
 * The run area (column "run") showing the stack `stack`, or hidden without one: `col` with only
 * hidden and its stack changed (a run terminal sitting directly in it, from an older version,
 * dropped), else a new one (in place of a `run` that is no column).
 * @param {any} col @param {{ kids: { id: string, terminal: string }[], active: string } | null} stack
 */
function column(col, stack) {
  const base =
    col?.type === "column"
      ? col
      : {
          id: RUN,
          type: "column",
          size: { weight: 1 },
          children: [
            {
              id: HEADER,
              type: "block",
              size: { px: 32 },
              resizable: false,
              content: { mod: "bakers", props: { view: "ticket.run" } },
            },
          ],
        };
  if (!stack) return { ...base, hidden: true };
  const old = findNode(base, STACK);
  const node = {
    ...(old?.type === "stack" ? old : { id: STACK, type: "stack", size: { weight: 1 } }),
    active: stack.active,
    children: stack.kids.map((k) => {
      const had = (old?.children ?? []).find((/** @type {any} */ c) => c.id === k.id);
      return { ...(had ?? { id: k.id, type: "block" }), content: { terminal: k.terminal } };
    }),
  };
  const rest = base.children.filter((/** @type {any} */ c) => c.id !== TERMINAL);
  const children = rest.some((/** @type {any} */ c) => c.id === STACK)
    ? rest.map((/** @type {any} */ c) => (c.id === STACK ? node : c))
    : [...rest, node];
  return { ...base, hidden: false, children };
}

/**
 * The window task's tick: the run area below the panel body shows the selected ticket's live
 * run and its shells, or hides. Synchronous; it writes the tree only on a real change
 * (it rewrites the layout file): other stack children, a missing stack or a misplaced
 * column, and only while the panel is shown; else layout.show or layout.hide, or (the column
 * shown) layout.select for another shown tab. The tree is written by a command (setLayout), one at a time; its answer syncs again.
 * When it cannot be written, the reason shows once and the area hides unless it holds the
 * ticket's own agent.
 * It never resizes the panel (a written tree copies its size as read), never shows or hides it,
 * never ends a terminal and never focuses, but for Show agent.
 * @param {number} [now]
 */
export function syncRun(now = Date.now()) {
  const root = layout();
  const panel = findNode(root, PANEL);
  const body = findNode(panel, PANEL_BODY);
  if (!panel || !body) return;
  // A selection shown in the panel this moment (selectTicket) may not be in layout() yet: the
  // write keeps the panel shown on its ticket child instead of copying the stale tree back.
  // The child asked for last decides: another one shown right after the selection stays.
  const asked = lastShown();
  const elsewhere = asked !== null && asked.child !== "ticket";
  const fresh = !elsewhere && now - Number(shared("bakers.panelAt") ?? 0) < 2000;
  // Another child asked for this moment, which layout() may not show yet either.
  const leaving = elsewhere && now - asked.at < 2000;
  // Hidden, or just hidden and still shown in layout(): no tree is written then. It is a copy that
  // lands later, and would hide a panel opened meanwhile or show one just hidden.
  const hiding = now - Number(shared("bakers.panelHiddenAt") ?? 0) < 2000;
  const closed = hiding || (panel.hidden && !fresh);
  const onTicket = !leaving && (body.active === "ticket" || fresh);
  const want = shared("bakers.runHidden") || !onTicket ? null : selectedRun();
  const id = selectedTicket();
  const stack = want ? wanted(/** @type {string} */ (id), want) : null;
  const key = wantKey(id, stack);
  if (failed !== key) failed = null;
  const col = findNode(root, RUN);
  if (!col && !want) return settleFocus(want, false, now);
  const placed = (panel.children ?? []).some((/** @type {any} */ c) => c.id === RUN);
  const inStack = findNode(col, STACK);
  const stale = !placed || (stack && !holds(inStack, stack.kids));
  if (stale && failed === null && !closed) {
    const base = placed ? root : withoutNode(root, RUN);
    const next = withNode(base, column(placed ? col : null, stack), PANEL, PANEL_BODY);
    if (next) {
      const p = findNode(next, PANEL);
      const b = findNode(p, PANEL_BODY);
      if (!b.size) b.size = { weight: 1 };
      if (fresh) {
        p.hidden = false;
        b.active = "ticket";
      }
      if (leaving) b.active = asked.child;
      const underWay = pending !== null && now - pending.at < GIVE_UP;
      const lagging = last !== null && last.key === key && now - last.at < 2000;
      if (!underWay && !lagging) void writeTree(next, key, id, now);
      return settleFocus(want, false, now);
    }
    if (want) refused(key, id, "the layout's panel-body is not directly in its panel");
  }
  // After a failed write the area may still hold the ticket's own agent (only a shell differs).
  const show = want && (!stale || findNode(col, TERMINAL)?.content?.terminal === want.address);
  // A hidden column is shown first; its tab switches on a later tick, once layout() shows it,
  // so the write memo holds one command while layout() lags.
  const hidden = Boolean(col?.hidden);
  const otherTab = Boolean(show && stack && inStack && inStack.active !== stack.active);
  if (show && hidden) write("layout.show", { id: RUN }, now);
  else if (col && !show && !hidden) write("layout.hide", { id: RUN }, now);
  else if (stack && otherTab && findNode(inStack, stack.active))
    write("layout.select", { stack: STACK, child: stack.active }, now);
  const shown = !stale && !(hidden && otherTab) && !closed;
  settleFocus(want, shown, now);
}

/**
 * A focus request from Show agent: the run is focused once it shows for the selected ticket the
 * request names (Herdr finds only a visible terminal). A selection moved elsewhere drops it, and
 * so do 5 s without a shown run.
 * @param {any} want @param {boolean} shown the run's block is visible, or is with the commands
 * just sent @param {number} now
 */
function settleFocus(want, shown, now) {
  const ask = /** @type {{ id: string, at: number } | null} */ (shared("bakers.runFocus"));
  if (!ask) return;
  const fresh = now - ask.at <= 5000 && ask.id === selectedTicket();
  if (fresh && !(want && shown)) return;
  if (fresh) run("pane.focus", { terminal: want.address });
  setShared("bakers.runFocus", null);
}

/** The header's Hide: the run area stays hidden until Show agent; the run is untouched. It goes
 *  through the write memo, so a Show agent right after is never taken for a repeat. */
export function hideRun() {
  setShared("bakers.runHidden", true);
  write("layout.hide", { id: RUN }, Date.now());
}

/** Show agent from anywhere: selects the ticket, shows the panel and its run, even after Hide,
 *  switches the run area to the agent's tab and focuses the run once it shows. @param {string} id */
export function showAgent(id) {
  selectTicket(id);
  selectTab(id, null);
  setShared("bakers.runHidden", false);
  setShared("bakers.runFocus", { id, at: Date.now() });
  failed = null;
  syncRun();
}
