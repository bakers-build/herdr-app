// shell/state: what every Bakery view agrees on: the agent shown in the chat, the screen in the stack, the
// sidebar, the tabs, and the one runtime owner that runs the Bakery's tasks and key commands.
// Kept in shared() so the copies of this mod (one per layout block) see the same value.
// The shell imports no module: other modules reach it through the registry (bakery.command,
// bakery.task, bakery.dismiss, action) and by shared keys.
import {
  agents,
  panes,
  focused,
  shared,
  setShared,
  run,
  spaces,
  closeOverlay,
  appHome,
  readTextFile,
  nextCommand,
} from "herdr";
import { all, get } from "../core/registry.js";
import { openRoute } from "../core/router.js";
import { loadConfig, updateSeen, chatOn } from "./store.js";

/** What the Terminal button opens and agentName() names: an agent, or a tab's terminal pane.
 *  @typedef {Pick<import("herdr").AgentInfo, "address" | "tab" | "program" | "app"> & { tab_name: string | null }} TermTarget */

export const BAR_H = 56;

export const KEY_AGENT = "bakery.agent";
// The screen in the stack, as this mod last selected it (layout() is the file, not the live tree).
export const KEY_SCREEN = "bakery.screen";
// The machine whose Flockbook helper the tab menu asked to remove (the chat asks first).
export const KEY_REMOVE = "bakery.helper.remove";
// "box/t7" (or "hc:box/t7") → "box"; a local terminal → null. Only one level.
/** @param {string | null | undefined} address */
export function machineOf(address) {
  const p = String(address ?? "")
    .replace(/^hc:/, "")
    .split("/");
  return p.length === 2 && p[0] && p[1] ? p[0] : null;
}
// "settings" was a screen before the settings became a dialog; a saved one shows the chat.
export const shownScreen = () => {
  const s = /** @type {string | null | undefined} */ (shared(KEY_SCREEN));
  return s && s !== "settings" ? s : "chat";
};
/** @param {string} child */
export function showScreen(child) {
  setShared(KEY_SCREEN, child);
  run("layout.select", { stack: "screen", child });
}

// Whether the sidebar shows. layout() gives the file, not the live tree, so the mod keeps its own
// copy: read once from the app's saved layout state, then set by toggleSidebar().
export const KEY_SIDEBAR = "bakery.sidebar";
export const sidebarShown = () => shared(KEY_SIDEBAR) === true;
export function toggleSidebar() {
  const show = !sidebarShown();
  endPeek();
  if (show) updateSeen();
  setShared(KEY_SIDEBAR, show);
  run(show ? "layout.show" : "layout.hide", { id: "sidebar" });
}
// The pointer at the window's left edge floats the sidebar over the content (a frameless popup that
// the side view draws as a panel), so the content does not move. It closes when the pointer leaves
// it, on Esc or on a click beside it. KEY_PEEK holds the popup's id while it is open.
export const KEY_PEEK = "bakery.sidebar.peek";
export const EDGE_PX = 4;
export const PEEK_W = 260,
  PEEK_GAP = 8;
// A popup is as tall as its content unless given px, so the views note the window's height.
export const KEY_WIN_H = "bakery.window.height";
export const KEY_WIN_W = "bakery.window.width";
export const KEY_SIDE_W = "bakery.sidebar.width";
// `above`: px of the window above the view (the top bar's 56 for the screens under it).
/** @param {{ height?: number } | null | undefined} size @param {number} [above] */
export function noteWindowHeight(size, above = 0) {
  const px = /** @type {number} */ (size?.height); // undefined compares false
  const h = Math.round(size?.height ?? 0) + (px > 0 ? above : 0);
  if (h > 0 && shared(KEY_WIN_H) !== h) setShared(KEY_WIN_H, h);
}
/** @param {import("gpui-kit").MouseMoveEvent} e */
export function peekAtEdge(e) {
  if (sidebarShown() || shared(KEY_PEEK) || (e?.position?.x ?? 99) > EDGE_PX) return;
  // A window, not a popup: a popup sizes to its content and ignores the height. The panel closes
  // itself when the pointer leaves it, and stops presses so they don't drag it.
  const id = openRoute(
    "shell.side",
    { peek: true },
    {
      kind: "window",
      frame: "none",
      at: { x: PEEK_GAP, y: PEEK_GAP },
      width: PEEK_W,
      height: /** @type {number} */ (shared(KEY_WIN_H) ?? 800) - PEEK_GAP * 2,
    },
  );
  setShared(KEY_PEEK, id);
  updateSeen();
}
export function endPeek() {
  const id = /** @type {string | null | undefined} */ (shared(KEY_PEEK));
  if (!id) return;
  setShared(KEY_PEEK, null);
  closeOverlay(id);
}
// The panel went (Esc, a click beside it, or endPeek): forget it so the edge opens it again.
/** @param {string} id */
export function peekClosed(id) {
  if (shared(KEY_PEEK) === id) setShared(KEY_PEEK, null);
}
// Adds the edge watch to a view's root.
/** @template {import("gpui-kit").Element} T @param {T} el @returns {T} */
export const watchEdge = (el) => el.on_mouse_move((e) => peekAtEdge(e));

export async function loadSidebar() {
  if (shared(KEY_SIDEBAR) !== undefined) return;
  let hidden = true;
  try {
    const text = await readTextFile(`${appHome()}/layouts/.state/bakery.json`);
    const v = text ? JSON.parse(text)?.nodes?.sidebar?.hidden : undefined;
    if (typeof v === "boolean") hidden = v;
  } catch {
    /* no saved state: the file's default */
  }
  if (shared(KEY_SIDEBAR) === undefined) setShared(KEY_SIDEBAR, !hidden);
}

// The agents of the shown space, in herdr's order.
export function spaceAgents() {
  const space = spaces().find((s) => s.active);
  const all = agents();
  return space ? all.filter((a) => a.space === space.id) : all;
}

// The shown space, and its tabs that are not put away (tab.settle), in herdr's order.
export function activeSpace() {
  return spaces().find((s) => s.active) ?? null;
}
export function spaceTabs() {
  return (activeSpace()?.tabs ?? []).filter((t) => !t.settled);
}
// Herdr's active tab, as Herdr has it.
const herdrTab = () => activeSpace()?.tabs?.find((t) => t.active) ?? null;
// The tab the shell selects back while Herdr has not applied it yet (syncScreen): { id, from: the tab Herdr made
// active, at }. It counts only while Herdr is still on `from`, for at most 2 s; then the shell gives up.
const KEY_BACK = "bakery.tab.back";
// Ends a select back (the person's pick, a restart, syncScreen taking a tab in).
const endBack = () => void (shared(KEY_BACK) && setShared(KEY_BACK, null));
/** @returns {{ id: string, from: string, at: number } | null} */
function selectingBack() {
  const back = /** @type {{ id: string, from: string, at: number } | null | undefined} */ (
    shared(KEY_BACK)
  );
  return back && herdrTab()?.id === back.from && Date.now() - back.at < 2000 ? back : null;
}
// The shown tab: Herdr's active one, or, while the shell selects the person's tab back, that tab.
export function activeTab() {
  const t = herdrTab();
  const back = selectingBack();
  if (!back) return t;
  return (spaces() ?? []).flatMap((s) => s.tabs ?? []).find((x) => x.id === back.id) ?? t;
}
/** @param {string} id */
export function tabAgents(id) {
  return agents().filter((a) => a.tab === id);
}

// The agent the chat shows: an agent of the shown tab (the one picked here, else the focused one,
// else the first). Null when that tab has no agent. Without tab data, any agent of the space.
export function currentAgent() {
  const tab = activeTab();
  const list = tab ? tabAgents(tab.id) : spaceAgents();
  const picked = shared(KEY_AGENT);
  const f = focused();
  return (
    list.find((a) => a.address === picked) ??
    list.find((a) => f && (a.address === f.agent || a.address === f.terminal)) ??
    list[0] ??
    null
  );
}

// What the Terminal button and ctrl-` open: the chat's agent; on a tab with no agent, the tab's focused terminal
// pane, else its first. An agent that stopped reporting its status (issue #11, item 5: Claude Code after a new
// session id) leaves its tab with no agent while it still runs there. Null for a tab with no terminal pane.
/** @returns {TermTarget | null} */
export function currentTerminal() {
  const a = currentAgent();
  if (a) return a;
  const tab = activeTab();
  if (!tab) return null;
  const list = (panes() ?? []).filter((p) => p.tab === tab.id && p.terminal);
  const f = focused();
  const p =
    list.find((x) => x.focused) ?? list.find((x) => f && x.terminal === f.terminal) ?? list[0];
  return p
    ? {
        address: /** @type {string} */ (p.terminal),
        tab: p.tab,
        tab_name: tab.named ? tab.name : null,
        program: p.program,
        app: p.app,
      }
    : null;
}

// A tab's label: its name when someone named it, else its agent's name, else its number ("3").
/** @param {import("herdr").TabInfo} tab */
export function tabLabel(tab) {
  if (tab.named) return tab.name;
  const a = tabAgents(tab.id)[0];
  return a ? agentName(a) : tab.name;
}

// The screen for a tab: the chat when an agent runs in it, else the tab's own terminals.
// The chat for a tab with an agent in one pane; the tab's panes once it is split (or for a shell).
// Chat or Terminal for a tab with one agent (⌘K in a run: "Show run as terminal"; ⌃`): "terminal" shows its terminal
// as Herdr draws it (the "tab" screen) instead of the chat, kept per tab. Not while the chat shows a run's log.
export const KEY_VIEW = "bakery.tab.view"; // { [tab id]: "terminal" }
/** @param {{ id: string }} tab */
const asTerminal = (tab) =>
  /** @type {Record<string, string> | undefined} */ (shared(KEY_VIEW))?.[tab.id] === "terminal";
/** @param {import("herdr").TabInfo | null | undefined} tab */
export const canSwitchView = (tab) =>
  Boolean(
    chatOn() &&
      tab &&
      tabAgents(tab.id).length &&
      (tab.panes ?? 1) <= 1 &&
      !shared("bakery.chat.log.rev"),
  );
/** @param {import("herdr").TabInfo} tab @param {string} view */
export function setTabView(tab, view) {
  const all = {
    .../** @type {Record<string, string>} */ (shared(KEY_VIEW) ?? {}),
  };
  if (view === "terminal") all[tab.id] = "terminal";
  else delete all[tab.id];
  setShared(KEY_VIEW, all);
  showScreen(screenFor(tab));
}
/** @param {import("herdr").TabInfo | null | undefined} tab */
export const screenFor = (tab) =>
  chatOn() && tab && tabAgents(tab.id).length && (tab.panes ?? 1) <= 1 && !asTerminal(tab)
    ? "chat"
    : "tab";

// The tab (or terminal) the Bakery last showed on purpose, and when: that tab, made active by Herdr within 3 s, is not
// undone (syncScreen). { tab?, terminal?, at }; the key ends in ".at" as it changes with the time.
const KEY_ASKED = "bakery.tab.asked.at";
/** A tab the person picked on purpose outside showTab/showAgent (the switcher's landing, an Ask's Open terminal).
 *  @param {{ tab?: string | null, terminal?: string }} target */
export const asked = (target) => {
  endBack();
  setShared(KEY_ASKED, { ...target, at: Date.now() });
};
/** @param {string} id */
function askedFor(id) {
  const m = /** @type {{ tab?: string, terminal?: string, at: number } | null | undefined} */ (
    shared(KEY_ASKED)
  );
  if (!m || Date.now() - m.at >= 3000) return false;
  return m.tab === id || (panes() ?? []).some((p) => p.tab === id && p.terminal === m.terminal);
}

/** @param {import("herdr").TabInfo} tab */
export function showTab(tab) {
  setShared("bakery.chat.log.rev", null); // the chat shows a live agent again, not an ended run's log
  setShared(KEY_AGENT, null);
  asked({ tab: tab.id });
  run("tab.select", { id: tab.id });
  showScreen(screenFor(tab));
}

// Closes a tab (herdr asks first when it is the space's last tab). Each tab.close hook first takes out of the tab
// what must outlive it (a running run, parked) and gives back those terminals. A park finishes in the background, so
// a tab.close after it could apply first and end the run: then each other pane closes by itself, and the tab goes
// with its last pane; a terminal whose park fails stays in the tab.
/** @param {string} id */
export function closeTab(id) {
  const kept = all("tab.close").flatMap((h) => h.run(id) ?? []);
  if (!kept.length) return void run("tab.close", { id });
  for (const p of panes() ?? [])
    if (p.tab === id && !kept.includes(p.terminal)) run("pane.close", { pane: p.pane });
}
/** @param {{ tab: string }} a */
export const closeAgent = (a) => closeTab(a.tab);

// A label for people: the tab's name when someone named it, else the program ("Claude Code").
/** @param {TermTarget | null | undefined} a */
export function agentName(a) {
  if (!a) return "";
  if (a.tab_name && !/^\d+$/.test(a.tab_name) && !/^tb\d+$/.test(a.tab_name)) return a.tab_name;
  return a.program?.name ?? a.app ?? "Agent";
}

/** @param {string} address */
export function showAgent(address) {
  setShared("bakery.chat.log.rev", null); // the chat shows a live agent again, not an ended run's log
  setShared(KEY_AGENT, address);
  const tab = agents().find((x) => x.address === address)?.tab;
  asked({ tab, terminal: address });
  run("agent.focus", { terminal: address });
  // As its tab's Chat | Terminal switch says.
  showScreen(!chatOn() || (tab && asTerminal({ id: tab })) ? "tab" : "chat");
}

export function showOverview() {
  showScreen("overview");
}

// The Bakery settings: a dialog over the window, as Herdr's own Settings (dimmed behind it; Esc or a
// click beside it closes it). The file is read again, in case someone edited it. Opening it again
// replaces the open one, so there is never a second (closing an id that is gone does nothing).
export const KEY_SETTINGS = "bakery.settings"; // the open settings dialog's overlay id
export function showSettings() {
  void loadConfig();
  const open = /** @type {string | null | undefined} */ (shared(KEY_SETTINGS));
  if (open) closeOverlay(open);
  setShared(KEY_SETTINGS, openRoute("shell.settings"));
}
// The dialog went (Esc, a click beside it, its close button).
/** @param {string | null | undefined} id */
export function settingsClosed(id) {
  if (id && shared(KEY_SETTINGS) === id) setShared(KEY_SETTINGS, null);
}

// Opens a tab of any space: that space, that tab, and its screen.
/** @param {string} spaceId @param {import("herdr").TabInfo} tab */
export function openTab(spaceId, tab) {
  setShared("bakery.chat.log.rev", null); // the chat shows a live agent again, not an ended run's log
  setShared(KEY_AGENT, null);
  asked({ tab: tab.id });
  run("space.select", { id: spaceId });
  run("tab.select", { id: tab.id });
  showScreen(screenFor(tab));
}

// Agents that wait for the owner, in every space.
export function needing() {
  return agents().filter((a) => a.status === "blocked");
}

// Shows a space's chat. The pick is cleared, so the chat starts at the space's focused or first agent.
/** @param {string} id */
export function showSpace(id) {
  setShared("bakery.chat.log.rev", null); // the chat shows a live agent again, not an ended run's log
  setShared(KEY_AGENT, null);
  endBack();
  run("space.select", { id });
  showScreen(chatOn() ? "chat" : "tab");
}

// Right-click menus: a popup with one row per item (shell/view/menu.js).
export const MENU_ROW_H = 28,
  MENU_PAD = 6;
/** Item: { label, cmd?, args?, act?, danger?, sep? }. `act`: an action id. `sep`: a line above it.
 *  @typedef {{ label: string, cmd?: string, args?: Record<string, any>, act?: string, danger?: boolean, sep?: boolean }} MenuItem */

// `at`: where to open; "pointer" by default. A view in an overlay window passes the press's own
// position, as Herdr's pointer is not updated while the pointer is over an overlay.
/** @param {(MenuItem | null | false | undefined)[]} items @param {"pointer" | { x: number, y: number }} [at] */
export function openMenu(items, at = "pointer") {
  const list = /** @type {MenuItem[]} */ (items.filter(Boolean));
  if (!list.length) return null;
  const seps = list.filter((i) => i.sep).length;
  return openRoute(
    "shell.menu",
    { items: list },
    { at, height: MENU_PAD * 2 + list.length * MENU_ROW_H + seps * 9 + 2 },
  );
}

// --- the runtime owner ---

const KEY_CMD = "bakery.command"; // the last key command and when, so two copies don't both act

/** A key command (keys.json "bakers.<command>[:arg]"): every bakery.dismiss first (it closes an overlay the
 *  command replaces), unless the command is registered with `keep`; then the command's run with the arg.
 *  As legacy, a name matches exactly: "<command>:arg" reaches only a command registered with `arg`
 *  ("open:<id>", "pal:<page>"), and such a command needs the ":"; `arg: "optional"` takes both forms
 *  ("switcher", "switcher:prev"), the plain one with the arg "". Gives what the run gave, as top.js command did.
 *  @param {string} c */
export async function dispatch(c) {
  const [name, ...rest] = String(c).split(":");
  let cmd = get("bakery.command", name);
  if (cmd?.arg !== "optional" && Boolean(cmd?.arg) !== rest.length > 0) cmd = null;
  if (!cmd?.keep) for (const d of all("bakery.dismiss")) d.run();
  return await cmd?.run(rest.join(":"));
}

// The route shell.top is the runtime owner: it starts every bakery.task and, with `commands`, is the only copy
// that runs the key commands. Every copy got each key: a toggle (⌃`, cmd-K) ran in two copies, one late, past
// KEY_CMD's window, and flipped back (2026-12-01). KEY_CMD stays for a copy that starts twice.
/** @typedef {{ seen?: string | null, chat?: boolean, tabs?: string[] }} Owner */
/** @param {import("gpui-kit").Context | null | undefined} cx @param {Owner} owner @param {boolean} commands */
export function startBakery(cx, owner, commands) {
  owner.seen = undefined;
  owner.chat = undefined;
  owner.tabs = undefined;
  endBack();
  // The layout starts on the chat: with the chat off, the terminal at once, not after the first shell.screen tick.
  if (cx && !chatOn() && shownScreen() === "chat") syncScreen(owner);
  for (const task of all("bakery.task")) {
    // Legacy guarded each start-time spawn (cx?.spawn?.), so a null cx starts nothing.
    if (task.now && cx) task.run(cx, owner);
    if (task.every !== null)
      cx?.timer?.every(task.every, (/** @type {any} */ cx) => task.run(cx, owner));
  }
  if (commands)
    cx?.spawn?.(async (cx) => {
      for (;;) {
        const c = await nextCommand();
        const last = /** @type {{ c: string, at: number } | undefined} */ (shared(KEY_CMD)),
          at = Date.now();
        if (last && last.c === c && at - last.at < 150) continue;
        setShared(KEY_CMD, { c, at });
        void dispatch(c);
        cx.notify();
      }
    });
}

// Keeps the screen right for the shown tab: the chat for an agent, the tab's terminals for a
// shell. It acts only when the tab changes or an agent starts or stops in it, so a choice
// made by hand (Needs you, the tab's terminals) stays until then. Flipping the chat switch moves only a shown chat.
// A new tab Herdr made active on its own (a tab.unasked hook says so: a run that started) is selected back on a tab's
// screen (chat, tab). Tickets, Asks, a ticket page and a run's log move only for the person's own tab action: a pick of
// a tab that was there, or a new tab without a run; never for Herdr's pick after a close, or an agent starting or
// stopping.
/** @param {Owner} owner */
export function syncScreen(owner) {
  const tab = herdrTab();
  const now = tab ? `${tab.id}:${screenFor(tab)}` : null;
  const known = owner.tabs;
  const ids = (spaces() ?? []).flatMap((s) => (s.tabs ?? []).map((t) => t.id));
  const back = /** @type {{ id: string, from: string, at: number } | null | undefined} */ (
    shared(KEY_BACK)
  );
  // A select back Herdr has not applied, on any screen: nothing is taken in, so Herdr's late arrival at the person's
  // tab moves nothing. After 2 s the shell gives up: it takes the tab in and leaves the screen as it is. Herdr applying
  // it, the person's tab closing or the tab no longer an unasked run's (the person's pick) end it as well.
  if (
    back &&
    tab?.id === back.from &&
    ids.includes(back.id) &&
    all("tab.unasked").some((h) => h.run(tab.id))
  ) {
    if (Date.now() - back.at < 2000) {
      const sp = (spaces() ?? []).find((s) => (s.tabs ?? []).some((t) => t.id === back.id));
      if (sp && !sp.active) run("space.select", { id: sp.id });
      return void run("tab.select", { id: back.id });
    }
    endBack();
    owner.tabs = ids;
    owner.seen = now;
    return;
  }
  endBack();
  const chat = chatOn();
  const flipped = owner.chat !== undefined && owner.chat !== chat;
  owner.chat = chat;
  owner.tabs = ids;
  // The chat switched off while it shows: the tab's terminal, or the Tickets screen for a run's log. Not while
  // the chat screen asks before a helper goes (the tab menu's Remove helper): it shows only that card then.
  if (!chat && shownScreen() === "chat" && !shared(KEY_REMOVE)) {
    const log = shared("bakery.chat.log.rev");
    setShared("bakery.chat.log.rev", null);
    owner.seen = now;
    return showScreen(tab && !log ? "tab" : "overview");
  }
  if (now === owner.seen) return;
  const shown = shownScreen();
  // A run's log in the chat is a page, not Herdr's tab.
  const onTab = shown === "tab" || (shown === "chat" && shared("bakery.chat.log.rev") == null);
  const prev = owner.seen?.slice(0, owner.seen.lastIndexOf(":"));
  const moved = Boolean(tab && prev && tab.id !== prev);
  const there = Boolean(prev && owner.tabs.includes(prev)); // the tab the person looked at is still open
  const unasked =
    moved &&
    tab &&
    known &&
    !known.includes(tab.id) &&
    !askedFor(tab.id) &&
    all("tab.unasked").some((h) => h.run(tab.id));
  if (onTab && unasked && there && tab && prev) {
    // Not taken in until Herdr has selected the person's tab again, so a late select is not read as their pick.
    owner.tabs = known;
    setShared(KEY_BACK, { id: prev, from: tab.id, at: Date.now() });
    const sp = (spaces() ?? []).find((s) => (s.tabs ?? []).some((t) => t.id === prev));
    if (sp && !sp.active) run("space.select", { id: sp.id });
    return void run("tab.select", { id: prev });
  }
  const sameTab = flipped && tab && owner.seen?.startsWith(`${tab.id}:`);
  owner.seen = now;
  if (!tab || sameTab || (!onTab && !(moved && there && !unasked))) return;
  // layout() is the file, not the live tree, so the shown screen is unknown: select it outright.
  showScreen(screenFor(tab));
}
