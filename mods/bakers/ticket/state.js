// ticket/state: the Bakery's ticket navigation: the ticket detail page (Ticket | Run | Ask), a run's terminal
// shown in its tab, another mod's request to open a ticket, following a ticket to its next run, opening and
// closing the cmd-K palette and the ticket switcher, and the ticket page's documents (in memory).
import {
  shared,
  setShared,
  closeOverlay,
  terminals,
  agents as herdrAgents,
  panes as herdrPanes,
  spaces as herdrSpaces,
  run as herdrRun,
} from "herdr";
import {
  showAgent as showChat,
  showScreen,
  showTab,
  shownScreen,
  currentTerminal,
  syncScreen,
  activeTab,
  tabAgents,
  machineOf,
} from "../shell/state.js";
import { chatLog, openRunLog } from "../chat/state.js";
import { setting, chatOn } from "../shell/store.js";
import { openRoute } from "../core/router.js";
import { data, findRow, runTerminalOf } from "./bakery.js";
import { bakeryTicket as readTicket, bakeryComments as comments } from "./repository.js";
import { why } from "./presenter/bakery.js";

// The ticket detail page: the ticket-head block (identifier, title, Ticket | Run | Ask) over the
// "ticket", "chat" or "asks" screen. { identifier, project, tab: "ticket" | "run" | "ask" } while it shows.
export const KEY_DETAIL = "bakers.detail";
export function leaveDetail() {
  if (!shared(KEY_DETAIL)) return;
  setShared(KEY_DETAIL, null);
  herdrRun("layout.hide", { id: "ticket-head" });
}

// A run terminal without a tab gets one (terminal.keep), which takes a moment: the address waits
// here until its agent has a tab, then that tab and its chat show (any mod may set it). { address, at, follow? }:
// `follow`, the ticket whose next run the follow handed over, ends the wait once the person leaves that ticket's page.
export const KEY_FOCUS = "bakers.pendingFocus";

/** Shows a run terminal's chat, giving it a tab first when it has none. @param {string} address */
export function focusRun(address) {
  const a = herdrAgents().find((x) => x.address === address && x.tab);
  if (a) {
    if (a.space) herdrRun("space.select", { id: a.space });
    herdrRun("tab.select", { id: a.tab });
    showChat(address);
    return;
  }
  // A terminal with a tab but no agent Herdr knows (a run's launch wrapper still at a dialog, before
  // the agent starts): its tab, the terminal itself, where the dialog can be answered.
  const pane = (herdrPanes() ?? []).find((x) => x.terminal === address && x.tab);
  const space = pane
    ? (herdrSpaces() ?? []).find((sp) =>
        (sp.tabs ?? []).some((t) => t.id === /** @type {import("herdr").PaneInfo} */ (pane).tab),
      )
    : null;
  const tab = space?.tabs.find((t) => t.id === /** @type {import("herdr").PaneInfo} */ (pane).tab);
  if (tab) {
    herdrRun("space.select", { id: /** @type {import("herdr").SpaceInfo} */ (space).id });
    showTab(tab);
    return;
  }
  herdrRun("terminal.keep", { terminal: address });
  setShared(KEY_FOCUS, { address, at: Date.now() });
}

// Another mod (the switcher) asks to open a ticket: shared("bakers.open.request") = its identifier.
export const KEY_OPEN_REQUEST = "bakers.open.request";
/** The open request waiting for the first load after a start, and since when. @type {{ want: unknown, at: number } | null} */
let held = null;

/** Whether ticket `id`'s page shows: its Ticket tab, or its Run tab while it shows the run's log or looks it up.
 *  @param {string} id */
function onPage(id) {
  const d = /** @type {import("./model.js").Detail | null | undefined} */ (shared(KEY_DETAIL));
  const s = shownScreen();
  return d?.identifier === id && (s === "ticket" || (s === "chat" && chatLog()?.identifier === id));
}

export function focusPending() {
  const want = shared(KEY_OPEN_REQUEST);
  if (want) {
    // "HERDRAPP-41" opens its ticket page, "HERDRAPP-41#run" (or #ask) that tab of it.
    const [id, tab] = String(want).split("#");
    const r = findRow(id);
    if (held?.want !== want) held = { want, at: Date.now() };
    // Before the first load after a start answers, memory has no row yet: the request waits for it, up to 20 s.
    if (r || data() || Date.now() - held.at >= 20000) {
      held = null;
      setShared(KEY_OPEN_REQUEST, null);
      if (r) openDetail(r, tab || "ticket");
    }
  }
  const p = /** @type {{ address: string, at: number, follow?: string } | null | undefined} */ (
    shared(KEY_FOCUS)
  );
  if (!p) return;
  if (Date.now() - p.at > 15000 || (p.follow && !onPage(p.follow))) {
    setShared(KEY_FOCUS, null);
    return;
  }
  const a =
    herdrAgents().find((x) => x.address === p.address && x.tab) ??
    (herdrPanes() ?? []).find((x) => x.terminal === p.address && x.tab);
  if (!a) return;
  setShared(KEY_FOCUS, null);
  focusRun(p.address);
}

/**
 * Opens a ticket's run: its terminal in a tab of its own (terminal.keep gives a terminal without a
 * pane one), then the chat. Returns false when the ticket has no live run terminal.
 * @param {import("./model.js").BakeryRow} r a row
 */
export function openRun(r) {
  const term = r.terminal ?? runTerminalOf(r.identifier);
  if (!term) return false;
  focusRun(term.address);
  return true;
}

// The ticket the "ticket" screen shows.
export const KEY_TICKET = "bakers.ticket.open";

/** A click on a ticket (Tickets, the sidebar, the switcher): its detail page, on the Ticket tab.
 *  @param {import("./model.js").BakeryRow} r */
export const openTicket = (r) => openDetail(r, "ticket");

/**
 * The ticket detail page on one tab: "ticket" (the ticket itself), "run" (its run's chat: the live
 * terminal, else the run's log), "ask" (the Asks of the ticket's project). Asks and the chat view are experiments
 * (Bakery settings, Experimental): with Asks off "ask" is the Ticket tab; with the chat off the Run tab shows the
 * live run's terminal, and an ended run's page its Ticket tab with a note.
 * @param {import("./model.js").BakeryRow} r @param {string} [tab]
 */
export function openDetail(r, tab = "ticket") {
  // Raw, not ask/state.js asksOn(): ask imports this file, so importing it back would make a cycle.
  if (tab === "ask" && !setting("experimental_asks")) tab = "ticket";
  setShared(KEY_DETAIL, {
    identifier: r.identifier,
    project: r.project?.id ?? null,
    tab,
    at: Date.now(),
  });
  setShared(KEY_TICKET, r.identifier);
  herdrRun("layout.show", { id: "ticket-head" });
  if (tab === "ticket") return showScreen("ticket");
  if (tab === "ask") return showScreen("asks");
  if (openRun(r)) return;
  if (!chatOn()) {
    setShared(KEY_DETAIL, {
      .../** @type {Record<string, unknown>} */ (shared(KEY_DETAIL)),
      tab: "ticket",
      note: "No live run here. The run's log shows in the chat view (Bakery settings, Experimental).",
    });
    return showScreen("ticket");
  }
  // No terminal here: the run's log in the chat (an ended run, or one in the herdr CLI).
  openRunLog(r, why(r))
    .then((found) => {
      if (!found) {
        setShared(KEY_DETAIL, {
          .../** @type {Record<string, unknown>} */ (shared(KEY_DETAIL)),
          tab: "ticket",
          note: "No run of this ticket left a log on this computer.",
        });
        showScreen("ticket");
        return;
      }
      showScreen("chat");
    })
    .catch(() => showScreen("ticket"));
}

/** The ticket in front: the ticket page's, else the run the chat shows (an ended or CLI run's log, or its terminal). */
export function frontTicket() {
  const d = /** @type {import("./model.js").Detail | null | undefined} */ (shared(KEY_DETAIL));
  if (d?.identifier) return d.identifier;
  const s = shownScreen();
  if (s !== "chat" && s !== "tab") return null; // "tab": a run shown as its terminal
  const log = s === "chat" ? chatLog() : null;
  if (log?.identifier) return log.identifier;
  const address = currentTerminal()?.address ?? null;
  return (terminals() ?? []).find((x) => x.address === address)?.labels?.["bakers.ticket"] ?? null;
}

// The run in front ended: its ticket's page shows and waits here for the ticket's next run,
// { identifier, after: the ended run's address, at, tab, agents: the Herdr tab under the page and its agent count },
// until that run shows or the person leaves the page; the page's Ticket and Run tabs keep the wait, anything else ends it.
export const KEY_FOLLOW = "bakers.follow";

/** The followed ticket's page over the tab Herdr selected, and the wait for its next run. On the Run tab (a restore
 *  after Herdr changed the tab under it) the page keeps that tab.
 *  @param {import("../shell/state.js").Owner} owner @param {import("./model.js").BakeryRow} row @param {string} after
 *  @param {boolean} [run] */
function showFollowed(owner, row, after, run = false) {
  // The shell takes in the tab Herdr selected first, so its next sync does not replace the page.
  syncScreen(owner);
  if (!run) openDetail(row, "ticket");
  else showScreen(chatLog() ? "chat" : "ticket"); // its log, or its lookup still running
  const t = activeTab();
  setShared(KEY_FOLLOW, {
    identifier: row.identifier,
    after,
    at: Date.now(),
    tab: t?.id ?? null,
    agents: t ? tabAgents(t.id).length : null,
  });
}

/**
 * Every 300 ms in the runtime owner: watches the run in front (a run terminal labelled bakers.ticket, as its chat,
 * its terminal or the ticket page's Run tab) and, once its terminal stops, shows its ticket's page, then the ticket's
 * next run.
 * @param {import("../shell/state.js").Owner & { front?: { address: string, identifier: string, live: boolean, pane: boolean, armed?: number, tab?: string | null } | null }} owner
 */
export function followRun(owner) {
  const was = owner.front ?? null;
  const s = shownScreen();
  const d = /** @type {import("./model.js").Detail | null | undefined} */ (shared(KEY_DETAIL));
  const log = /** @type {{ identifier?: string } | null | undefined} */ (chatLog());
  // A run's chat or terminal, not a run log: the person still looks where the run was.
  const looking = (s === "chat" || s === "tab") && !log;
  const address = looking ? (currentTerminal()?.address ?? null) : null;
  const terms = terminals() ?? [];
  const panes = herdrPanes() ?? [];
  const live = (/** @type {string} */ a) =>
    terms.some((x) => x.address === a && x.state === "live");
  const paned = (/** @type {string} */ a) => panes.some((p) => p.terminal === a);
  // A terminals list without the run's machine, or an empty panes list (Herdr reconnecting, a machine offline), says
  // nothing about the run.
  const reached = (/** @type {string} */ a) =>
    terms.some((x) => machineOf(x.address) === machineOf(a));
  // While armed, the active tab changing is Herdr's own when the armed tab closed (it selected another), else the
  // person's pick.
  const tabNow = activeTab()?.id ?? null;
  const picked =
    was?.armed &&
    tabNow !== was.tab &&
    (herdrSpaces() ?? []).some((sp) => (sp.tabs ?? []).some((x) => x.id === was.tab));
  // The watched run was in front a tick ago, or its pane closed less than 2 s ago, and the person opened nothing else
  // since (no other ticket's page, no other tab). It ended when its terminal stopped (gone or exited). Its pane closing
  // first only arms the watch for 2 s, since "Send back" (terminal.park) closes the pane and keeps the terminal running.
  const watched =
    was &&
    !(was.armed && (Date.now() - was.armed >= 2000 || picked)) &&
    looking &&
    (!d || d.identifier === was.identifier);
  const row =
    watched && was.live && reached(was.address) && !live(was.address)
      ? findRow(was.identifier)
      : null;
  if (was && row) {
    owner.front = null;
    return showFollowed(owner, row, was.address);
  }
  const armed = watched && (was.armed || (was.pane && panes.length > 0 && !paned(was.address)));
  // The same address stays watched while it is in front, also once Herdr no longer lists the terminal.
  const label = terms.find((x) => x.address === address)?.labels?.["bakers.ticket"];
  const same = armed || (address && address === was?.address);
  const at = was && armed ? was.address : address;
  const id = same ? was?.identifier : label;
  owner.front =
    at && id
      ? {
          address: at,
          identifier: id,
          // A list that does not reach the run keeps what the last one said: a run that ends meanwhile still counts.
          live: reached(at) ? live(at) : Boolean(same && was?.live),
          pane: paned(at),
          ...(was && armed ? { armed: was.armed ?? Date.now(), tab: tabNow } : {}),
        }
      : null;

  const f =
    /** @type {{ identifier: string, after: string, tab: string | null, agents: number | null } | null | undefined} */ (
      shared(KEY_FOLLOW)
    );
  if (!f) return;
  const t = activeTab();
  // On the Ticket tab, and on the Run tab showing this ticket's ended run's log, the shell keeps the page when a run
  // starts: a run's tab Herdr made active as that run started (this ticket's next one, or another's) neither ends the
  // wait nor needs the page back.
  const herdrs =
    (s === "ticket" || (s === "chat" && log?.identifier === f.identifier)) && t && runIn(t.id);
  if (!herdrs && ((t?.id ?? null) !== f.tab || (t ? tabAgents(t.id).length : null) !== f.agents)) {
    // The tab under the page changed: Herdr's own change (the ended run's tab closed and Herdr selected another, or an
    // agent stopped or started in it) shows the page again, on the tab it was on, over that tab; the person picking
    // another tab, or anything but the ticket's page, ends the wait.
    const closed = !(herdrSpaces() ?? []).some((sp) => (sp.tabs ?? []).some((x) => x.id === f.tab));
    const page =
      (s === "ticket" || s === "chat" || s === "tab") && (!d || d.identifier === f.identifier);
    const again = page && (closed || t?.id === f.tab) ? findRow(f.identifier) : null;
    if (!again) return setShared(KEY_FOLLOW, null);
    return showFollowed(owner, again, f.after, d?.tab === "run");
  }
  // The wait holds on the ticket's Ticket tab, and on its Run tab while that shows this ticket's run: its log, the
  // log still being looked up (screen "ticket"), or a run terminal of the ticket.
  const holds =
    d?.identifier === f.identifier &&
    (d.tab === "ticket"
      ? s === "ticket"
      : d.tab === "run" &&
        (s === "ticket" ||
          (s === "chat" && log?.identifier === f.identifier) ||
          label === f.identifier));
  if (!holds) return setShared(KEY_FOLLOW, null);
  const term = runTerminalOf(f.identifier, f.after);
  const next = term ? findRow(f.identifier) : null;
  if (!term || !next) return;
  setShared(KEY_FOLLOW, null);
  openDetail({ ...next, terminal: term }, "run"); // as a click on the run
  // A run still without a tab: the pending focus is the follow's, so leaving the page cancels it (focusPending).
  const p = /** @type {{ address: string } | null | undefined} */ (shared(KEY_FOCUS));
  if (p?.address === term.address) setShared(KEY_FOCUS, { ...p, follow: f.identifier });
}

/** Whether Herdr tab `tab` shows a run terminal (labelled bakers.ticket). @param {string} tab */
function runIn(tab) {
  const runs = (terminals() ?? []).filter((t) => t.labels?.["bakers.ticket"] != null);
  return (herdrPanes() ?? []).some(
    (p) => p.tab === tab && runs.some((t) => t.address === p.terminal),
  );
}

/** The shell's tab.unasked: a new active tab is Herdr's own pick when it shows a run (terminal.keep made it active as
 *  the run started) that the Bakery is not waiting to show (a pending focus: the Run button, the switcher). A tab
 *  without a run (cmd-T, "+") is the person's. @param {string} tab */
export function unaskedRun(tab) {
  const p = /** @type {{ address: string } | null | undefined} */ (shared(KEY_FOCUS));
  return (
    runIn(tab) && !(herdrPanes() ?? []).some((x) => x.tab === tab && x.terminal === p?.address)
  );
}

/** A tab being closed: each live run in it is parked (its pane goes, it keeps running; its ticket's Run tab gives it a
 *  tab again). Gives the addresses of every live run in the tab, a failed park too.
 *  @param {string} tab */
export function parkRuns(tab) {
  const runs = (terminals() ?? []).filter(
    (t) => t.state === "live" && t.labels?.["bakers.ticket"] != null,
  );
  const parked = (herdrPanes() ?? [])
    .filter((p) => p.tab === tab && runs.some((t) => t.address === p.terminal))
    .map((p) => /** @type {string} */ (p.terminal));
  for (const terminal of parked) {
    try {
      herdrRun("terminal.park", { terminal });
    } catch {
      // the run stays in its tab, still running: the caller never closes a pane it gave back
    }
  }
  return parked;
}

export const KEY_PALETTE = "bakery.palette"; // the open palette's overlay id
export const KEY_SWITCHER = "bakers-switcher.overlay"; // the ticket switcher's: one of the two at a time

/** Closes the palette when it is open; true if it was. */
export function closePalette() {
  const open = /** @type {string | null | undefined} */ (shared(KEY_PALETTE));
  if (!open) return false;
  setShared(KEY_PALETTE, null);
  closeOverlay(open);
  return true;
}

/** cmd-K: opens the palette. While it is open, ⌘K is the palette's own (the selected ticket's actions). An open
 *  ticket switcher closes first. */
export function togglePalette() {
  if (shared(KEY_PALETTE)) return;
  openPalette();
}

/** The palette, on its first page or on `page` ("needs", "tickets", "new": ⌘⇧I, ⌘⇧O, ⌘⇧N; Backspace goes to the first). */
/** @param {string | null} [page] */
export function openPalette(page = null) {
  closePalette();
  const sw = /** @type {string | null | undefined} */ (shared(KEY_SWITCHER));
  if (sw) {
    setShared(KEY_SWITCHER, null);
    closeOverlay(sw);
  }
  setShared(KEY_PALETTE, openRoute("ticket.palette", { ticket: frontTicket(), page }));
}

/** The ticket switcher (Ctrl+Tab, ⌘⇧K, the top bar's Tickets button); it records its own overlay once open. */
export const openSwitcher = () => openRoute("ticket.switcher");
/** Whether a ticket switcher is open: a key that would open one moves it instead (its own command loop). */
export const switcherOpen = () => Boolean(shared(KEY_SWITCHER));

// The ticket and bakers' own summary of it, shared by the head and the page, in memory: { [identifier]:
// { loading: ms } | { at, ticket, summary, qualification } | { at, error } }. shared(KEY_DOC_REV), when it last
// changed (ms), redraws every copy.
export const KEY_DOC_REV = "bakery.ticket.doc.rev";
/** What the page keeps of a ticket: one load (or the load in progress, or its error); the ticket and its comments
 *  are JSON as bakers' API gives them.
 *  @typedef {{ loading?: number, at?: number, ticket?: Record<string, any> | null, summary?: Record<string, any> | null, qualification?: Record<string, any> | null, error?: string }} Doc */
/** @type {Record<string, Doc> | null} */
let docs = null;
export const _resetForTests = () => {
  docs = null;
  held = null;
};
/** @param {Record<string, Doc> | null | undefined} all */
export const _setDocsForTests = (all) => (docs = all ?? null);
export const _docsForTests = () => docs;
/** At the owner's start: a revision whose documents memory lost goes; a fresh one stays. */
export function forgetDocs() {
  if (!docs && shared(KEY_DOC_REV) != null) setShared(KEY_DOC_REV, null);
}
/** @param {string} id @returns {Doc | null} */
export const docOf = (id) => docs?.[id] ?? null;
/** @param {string} id @param {Doc} v */
function setDoc(id, v) {
  docs = { ...(docs ?? {}), [id]: v };
  setShared(KEY_DOC_REV, Date.now());
}

/** Reads the ticket and its newest summary and qualification comments, at most every half minute. */
/** @param {import("gpui-kit").Context} cx @param {string | null | undefined} id */
export function loadDoc(cx, id) {
  if (!id) return;
  const d = docOf(id);
  if (d?.loading && Date.now() - d.loading < 20000) return;
  if (d && !d.loading && Date.now() - /** @type {number} */ (d.at) < 30000) return;
  setDoc(id, { ...(d ?? {}), loading: Date.now() });
  cx.spawn(async (cx2) => {
    try {
      const [ticket, list] = await Promise.all([
        readTicket(id),
        comments(id, ["summary", "qualification"], 10),
      ]);
      /** @param {string} type */
      const last = (type) => [...list].reverse().find((x) => x.type === type) ?? null;
      setDoc(id, {
        at: Date.now(),
        ticket,
        summary: last("summary"),
        qualification: last("qualification"),
      });
    } catch (/** @type {any} */ e) {
      setDoc(id, { at: Date.now(), error: String(e?.message ?? e) });
    }
    cx2.notify();
  });
}
