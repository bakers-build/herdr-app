// ticket/state: the Bakery's ticket navigation: the ticket detail page (Ticket | Run | Ask), a run's terminal
// shown in its tab, another mod's request to open a ticket, opening and closing the cmd-K palette and the
// ticket switcher, and the ticket page's documents (in memory).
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
} from "../shell/state.js";
import { chatLog, openRunLog } from "../chat/state.js";
import { openRoute } from "../core/router.js";
import { findRow, runTerminalOf } from "./bakery.js";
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
// here until its agent has a tab, then that tab and its chat show (any mod may set it).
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

export function focusPending() {
  const want = shared(KEY_OPEN_REQUEST);
  if (want) {
    setShared(KEY_OPEN_REQUEST, null);
    // "HERDRAPP-41" opens its ticket page, "HERDRAPP-41#run" (or #ask) that tab of it.
    const [id, tab] = String(want).split("#");
    const r = findRow(id);
    if (r) openDetail(r, tab || "ticket");
  }
  const p = /** @type {{ address: string, at: number } | null | undefined} */ (shared(KEY_FOCUS));
  if (!p) return;
  if (Date.now() - p.at > 15000) {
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
 * terminal, else the run's log), "ask" (the Asks of the ticket's project).
 * @param {import("./model.js").BakeryRow} r @param {string} [tab]
 */
export function openDetail(r, tab = "ticket") {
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
export const _resetForTests = () => (docs = null);
/** @param {Record<string, Doc> | null | undefined} all */
export const _setDocsForTests = (all) => (docs = all ?? null);
export const _docsForTests = () => docs;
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
