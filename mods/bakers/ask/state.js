// ask/state: the panel's record of agent asks in shared("bakers-ask.state"), the terminal helpers, and showAsks
// (the Asks screen). The record is trimmed from herdr-agent-ask's mods/asks/state.js (no config file, no decisions log).
import { shared, setShared, terminals, agents } from "herdr";
import { showScreen, shownScreen, showOverview } from "../shell/state.js";
import { setting } from "../shell/store.js";
import { leaveDetail } from "../ticket/state.js";

/** shared("bakers-ask.state").
 *  @typedef {{ schema: number, asks: import("./model.js").Ask[], answered: { id: string, at: number }[] }} State */

export const KEY = "bakers-ask.state";
const SCHEMA = 1;
export const MAX_ASKS = 60;
export const KEEP_MS = 24 * 3600 * 1000;

/** @returns {State} */
export function readState() {
  const s = /** @type {State | null | undefined} */ (shared(KEY));
  return s && s.schema === SCHEMA && Array.isArray(s.asks)
    ? s
    : { schema: SCHEMA, asks: [], answered: [] };
}

// Read, change, write; writes only when something changed so views don't re-render for nothing.
/** @template T
 *  @param {(s: State) => T} fn
 *  @returns {T} */
export function update(fn) {
  const before = JSON.stringify(readState());
  const s = JSON.parse(before);
  s.answered ??= [];
  const out = fn(s);
  if (JSON.stringify(s) !== before) setShared(KEY, s);
  return out;
}

/** @param {string} s */
export function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

// hc describes status as {app, state, kind?, msg?}; the app may flatten it to a word.
/** @param {Record<string, any> | null | undefined} t */
export const statusOf = (t) =>
  typeof t?.status === "string" ? t.status : (t?.status?.state ?? null);
/** @param {Record<string, any> | null | undefined} t */
export function reportOf(t) {
  if (t?.report && typeof t.report === "object") return t.report;
  return typeof t?.status === "object" && t.status ? t.status : null;
}
/** @param {Record<string, any> | null | undefined} t */
export const msgOf = (t) => reportOf(t)?.msg ?? "";

/** @param {string} address */
export const liveTerminal = (address) =>
  terminals().find((t) => t.address === address && t.state === "live") ?? null;

// The agent still sits at the same dialog it did when the ask was made.
/** @param {import("./model.js").Ask} ask */
export function stillAsking(ask) {
  if (String(ask.address).startsWith("cli:"))
    return /** @type {import("../core/terminal.js").CliAgent[]} */ (
      shared("bakers.cli") ?? []
    ).some((c) => `cli:${c.pane}` === ask.address && c.status === "blocked");
  const t = liveTerminal(ask.address);
  return Boolean(t) && statusOf(t) === "blocked" && msgOf(t) === ask.msg;
}

/** @param {string} address */
export const agentFor = (address) => agents().find((a) => a.address === address) ?? null;

// The sidebar's name for an agent: a named tab, else what the terminal says, else the program.
/** @param {import("herdr").AgentInfo | null | undefined} a
 *  @param {Record<string, any> | null | undefined} t */
export function agentName(a, t) {
  if (!a) return t?.name || t?.address || "agent";
  const tab = a.tab_name ?? "";
  if (tab && !/^\d+$/.test(tab)) return tab;
  const title = (a.title ?? "").replace(/^[^\p{L}\p{N}]+/u, "").trim();
  if (title && title !== a.program?.name && !/^[~/]/.test(title)) return title;
  return a.program?.name || tab || a.address;
}

/** @param {number} ms */
export function age(ms) {
  const m = Math.floor(ms / 60000);
  if (m < 1) return "now";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h` : `${Math.floor(h / 24)}d`;
}

// Asks are an experiment (Bakery settings, Experimental), off by default: they read the agents' terminal screens.
export const asksOn = () => setting("experimental_asks");

// The Asks screen from the sidebar: every ask, no ticket head. Nothing while Asks are off.
export function showAsks() {
  if (!asksOn()) return;
  leaveDetail();
  showScreen("asks");
}

// Asks switched off while their screen shows (the sidebar's, or a ticket page's Ask tab): the Tickets screen.
export function leaveAsks() {
  if (asksOn() || shownScreen() !== "asks") return;
  leaveDetail();
  showOverview();
}
