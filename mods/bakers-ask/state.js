// state: the panel's record of agent asks in shared("bakers-ask.state"), and the terminal helpers.
// Trimmed from herdr-agent-ask's mods/asks/state.js (no config file, no decisions log).
import { shared, setShared, terminals, agents } from "herdr";

export const KEY = "bakers-ask.state";
export const BAKERS = "bakers.tickets"; // published by the flockbook fork
const SCHEMA = 1;
export const MAX_ASKS = 60;
export const KEEP_MS = 24 * 3600 * 1000;

export function readState() {
  const s = shared(KEY);
  return s && s.schema === SCHEMA && Array.isArray(s.asks)
    ? s
    : { schema: SCHEMA, asks: [], answered: [] };
}

// Read, change, write; writes only when something changed so views don't re-render for nothing.
export function update(fn) {
  const before = JSON.stringify(readState());
  const s = JSON.parse(before);
  s.answered ??= [];
  const out = fn(s);
  if (JSON.stringify(s) !== before) setShared(KEY, s);
  return out;
}

export function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

// hc describes status as {app, state, kind?, msg?}; the app may flatten it to a word.
export const statusOf = (t) =>
  typeof t?.status === "string" ? t.status : (t?.status?.state ?? null);
export function reportOf(t) {
  if (t?.report && typeof t.report === "object") return t.report;
  return typeof t?.status === "object" && t.status ? t.status : null;
}
export const msgOf = (t) => reportOf(t)?.msg ?? "";

export const liveTerminal = (address) =>
  terminals().find((t) => t.address === address && t.state === "live") ?? null;

// The agent still sits at the same dialog it did when the ask was made.
export function stillAsking(ask) {
  if (String(ask.address).startsWith("cli:"))
    return (shared("bakers.cli") ?? []).some(
      (c) => `cli:${c.pane}` === ask.address && c.status === "blocked",
    );
  const t = liveTerminal(ask.address);
  return Boolean(t) && statusOf(t) === "blocked" && msgOf(t) === ask.msg;
}

export const agentFor = (address) => agents().find((a) => a.address === address) ?? null;

// The sidebar's name for an agent: a named tab, else what the terminal says, else the program.
export function agentName(a, t) {
  if (!a) return t?.name || t?.address || "agent";
  const tab = a.tab_name ?? "";
  if (tab && !/^\d+$/.test(tab)) return tab;
  const title = (a.title ?? "").replace(/^[^\p{L}\p{N}]+/u, "").trim();
  if (title && title !== a.program?.name && !/^[~/]/.test(title)) return title;
  return a.program?.name || tab || a.address;
}

export function age(ms) {
  const m = Math.floor(ms / 60000);
  if (m < 1) return "now";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h` : `${Math.floor(h / 24)}d`;
}
