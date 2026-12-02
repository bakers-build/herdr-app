// chat/state: what the chat shows besides a live agent (an ended or herdr CLI run's log), the agent's terminal
// window, and the chat's text size.
import { shared, setShared, closeOverlay, notify } from "herdr";
import { openLayout } from "../core/router.js";
import { agentName } from "../shell/state.js";
import { CHOICES, setting, setSetting } from "../shell/store.js";
import { findLog } from "./repository.js";

// The log stays in memory; shared(KEY_CHAT_LOG_REV), when it was set (ms), tells every copy that the chat shows one,
// and the shell clears it (null) to show a live agent again.
export const KEY_CHAT_LOG_REV = "bakery.chat.log.rev";
/** @typedef {import("./model.js").LogTarget} LogTarget */
/** @type {LogTarget | null} */
let log = null;
export const _resetForTests = () => (log = null);
/** @param {LogTarget | null | undefined} record */
export const _setForTests = (record) => (log = record ?? null);
/** The log the chat shows, else null (a cleared revision drops it). */
export function chatLog() {
  if (shared(KEY_CHAT_LOG_REV) == null) log = null;
  return log;
}
/** @param {LogTarget | null} record */
export function setChatLog(record) {
  log = record;
  setShared(KEY_CHAT_LOG_REV, record ? Date.now() : null);
}
/** At the owner's start: drops the log an older version kept in shared, and a revision whose log memory lost. */
export function forgetChatLog() {
  if (shared("bakers.chat.log") != null) setShared("bakers.chat.log", null);
  if (!log && shared(KEY_CHAT_LOG_REV) != null) setShared(KEY_CHAT_LOG_REV, null);
}

// The chat's text size (text_size) over the default 16 px: messages, code boxes and tables follow it.
/** @type {Record<string, number>} */
const TEXT_PX = { small: 14, default: 16, large: 18 };
export const textScale = () => TEXT_PX[setting("text_size")] / 16;
/** @type {Record<string, string>} */
const TEXT_NAME = { small: "Small", default: "Default", large: "Large" };
// The text-smaller / text-larger / text-default keys: one step along Small, Default, Large (no wrap).
/** @param {string} c */
export async function stepTextSize(c) {
  const order = CHOICES.text_size,
    i = order.indexOf(setting("text_size"));
  const to =
    c === "text-default"
      ? "default"
      : order[Math.max(0, Math.min(order.length - 1, i + (c === "text-larger" ? 1 : -1)))];
  if (to === order[i]) return false;
  const ok = await setSetting("text_size", to);
  if (ok) notify({ title: `Chat text: ${TEXT_NAME[to]}`, level: "info", timeout: 1500 });
  return ok;
}

/**
 * The run's log in the chat, for a ticket with no terminal here (an ended run, or one in the herdr CLI): true once
 * the log is the chat's, false when no run of the ticket left a log on this computer (nothing written). A failed
 * lookup rejects.
 * @param {import("../ticket/model.js").BakeryRow} r @param {string | null} waits what the row waits for, in words
 * @returns {Promise<boolean>}
 */
export async function openRunLog(r, waits) {
  const path = await findLog(r.branch);
  if (!path) return false;
  const w = waits;
  const live = Boolean(r.cli); // a herdr CLI run: alive, but not a terminal of this app
  setChatLog({
    identifier: r.identifier,
    path,
    waits: Boolean(w),
    live,
    title: `${r.identifier} · ${r.title}${r.run ? ` · run #${r.run.number ?? ""}` : ""} · ${live ? `herdr CLI ${/** @type {import("../core/terminal.js").CliAgent} */ (r.cli).pane}, read from its log` : "ended, its log"}`,
    note: live
      ? `${r.identifier} runs in the herdr CLI (${/** @type {import("../core/terminal.js").CliAgent} */ (r.cli).pane})${w ? `: ${w}` : ""}. Answer it under Ask.`
      : w
        ? `${r.identifier}: ${w}. The run has ended; its agent cannot take a reply.`
        : "This run has ended. Its agent cannot take a reply.",
  });
  return true;
}

// The agent's own terminal in a floating window, for anything the chat cannot do. A title bar
// (route chat.termbar) closes it, because Esc goes to the terminal. Opening it again replaces it.
export const KEY_TERM = "bakery.terminal"; // the open terminal window's overlay id

// ctrl-` and the Terminal button: open the agent's terminal window, or close it when it is open.
/** @param {import("../shell/state.js").TermTarget | null | undefined} a */
export function openTerminal(a) {
  const open = /** @type {string | null | undefined} */ (shared(KEY_TERM));
  if (open) {
    setShared(KEY_TERM, null);
    closeOverlay(open);
    return;
  }
  if (!a) return;
  // Our own frame (rounder than Herdr's): the root paints the terminal's background, so the bar and
  // the terminal's square corners sit inside the rounded edge. No inset around the terminal.
  const id = openLayout(
    {
      type: "column",
      background: "background",
      radius: 16,
      border: { width: 1, color: "border" },
      shadow: "lg",
      children: [
        {
          type: "block",
          size: { px: 42 },
          content: { route: "chat.termbar", params: { terminal: a.address, name: agentName(a) } },
        },
        { type: "block", content: { terminal: a.address } },
      ],
    },
    { kind: "window", key: "bakery-terminal", width: 0.7, height: 0.7, frame: "none" },
  );
  setShared(KEY_TERM, id);
}
