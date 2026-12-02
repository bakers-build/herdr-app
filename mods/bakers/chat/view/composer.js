// chat/view/composer: the chat's reply box.
// Under the chat: the status tag row (model, effort, context, cost, folder, branch, agent) and the
// box to reply in. Enter sends through the sidecar's `send`; "+" or a drop attaches files.
import { div, svg } from "gpui-kit";
import { v_flex, h_flex, Textarea, TextareaState } from "gpui-base";
import { panes, home, exec, window } from "herdr";
import { agentName, openMenu } from "../../shell/state.js";
import { flockIcon } from "../../ui/theme.js";
import { SPIN_MS } from "../../ui/motion.js";
import { hasCommand } from "../../core/helper.js";
import * as repository from "../repository.js";
import * as commands from "../commands.js";
import {
  AGENT_CHANGED,
  agentChanged,
  NEW_CONVERSATION,
  newConversation,
  MODELS,
  EFFORTS,
  modelName,
} from "../model.js";
import { setting } from "../../shell/store.js";
import { provider as voiceProvider, toggleVoice, isListening } from "../voice.js";
import { contextOf, contextReport, cwdOf } from "../repository.js";
import { openRoute } from "../../core/router.js";
import { shared, setShared } from "herdr";

export const STATUS_MS = 5000;

/** A tag of the status row.
 *  @typedef {{ kind: string, text: string, warn: boolean }} Tag */
/** A "/" command, or a value of one (`argItems`): what the list shows.
 *  @typedef {{ name: string, description?: string, hint?: string, screen?: boolean, args?: unknown[] }} Cmd */
/** The list `slash()` makes.
 *  @typedef {{ kind: string, query: string | null, items: Cmd[], pick: number, top: number, cmd: Cmd | null | undefined }} SlashState */

// The pane of a terminal address: its folder and branch.
/** @param {string} address */
export function paneOf(address) {
  return panes().find((p) => p.terminal === address) ?? null;
}

// A folder's last part ("app"), or "~" for home: the full path is too long for a tag.
/** @param {string | null | undefined} path */
export function shortPath(path) {
  if (!path) return "";
  if (path === home()) return "~";
  return path.replace(/\/+$/, "").split("/").pop() || "/";
}

// The tags to show, in order: the sidecar's (model, effort, context, cost), then folder, branch, agent.
// The sidecar's model, effort, context and cost (its other tags repeat what is added here),
// then the folder, the branch and the agent. A text shown twice is shown once.
const FROM_SIDECAR = ["model", "effort", "context", "cost"];
/** @param {import("herdr").AgentInfo | null | undefined} agent @param {Record<string, any> | null | undefined} status @returns {Tag[]} */
export function tagsFor(agent, status) {
  /** @type {Tag[]} */
  const out = (status?.tags ?? [])
    .filter((/** @type {Record<string, any>} */ t) => FROM_SIDECAR.includes(t.kind))
    .map((/** @type {Record<string, any>} */ t) => ({
      kind: t.kind,
      text: t.text,
      warn: Boolean(t.warn),
    }));
  const pane = agent ? paneOf(agent.address) : null;
  if (pane?.cwd) out.push({ kind: "cwd", text: shortPath(pane.cwd), warn: false });
  if (pane?.branch) out.push({ kind: "branch", text: pane.branch, warn: false });
  if (agent) out.push({ kind: "agent", text: agentName(agent), warn: false });
  const seen = new Set();
  return out.filter((t) => t.text && !seen.has(t.text) && seen.add(t.text));
}

// The "+" button opens the macOS file dialog through osascript (a mod has no file picker of its own), so it
// shows on macOS only. Elsewhere, drop files on the chat or paste an image.
export const canPick = () => (window()?.platform ?? "macos") === "macos";

// The macOS file dialog, through osascript. exec stops after 30 s.
export async function chooseFiles() {
  const script = [
    'set l to choose file with prompt "Attach files" with multiple selections allowed',
    'set o to ""',
    "repeat with f in l",
    "set o to o & POSIX path of f & linefeed",
    "end repeat",
    "return o",
  ];
  try {
    const r = await exec(
      "osascript",
      script.flatMap((s) => ["-e", s]),
    );
    if (r.code !== 0)
      return {
        files: [],
        error: /-128/.test(r.stderr)
          ? null
          : "The file dialog did not open. Drop the files on the chat instead.",
      };
    return {
      files: r.stdout
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean),
      error: null,
    };
  } catch {
    return {
      files: [],
      error: "The file dialog closes after 30 seconds. Drop the files on the chat instead.",
    };
  }
}

/** @param {string} p */
const base = (p) => /** @type {string} */ (p.split("/").pop());

// A path as the agent reads it: in single quotes when it has a space or a shell character.
/** @param {string} path */
export function quoted(path) {
  return /^[A-Za-z0-9_/.,:@%+=~-]+$/.test(path) ? path : `'${path.replace(/'/g, "'\\''")}'`;
}

// The text to send: the typed text, then each attached file's path. The sidecar's `send --file`
// expects the text to name every file (docs/protocol.md).
/** @param {string} text @param {string[]} files */
export function withFiles(text, files) {
  if (!files.length) return text;
  const paths = files.map(quoted).join(" ");
  return text ? `${text} ${paths}` : paths;
}

// ⌘V in the box (Ctrl+V on Linux). The box's own paste runs before any key handler and types the clipboard's
// text, so a file copied in Finder came in as its name. The mod binds the chord under its own key context
// instead (the keymap is the app's; the context keeps it to this box) and asks the sidecar first.
export const PASTE_ACTION = "bakery_paste";
export const PASTE_CONTEXT = "BakeryComposer";
let pasteBound = false;
/** @param {import("gpui-kit").Context | null | undefined} cx */
function bindPaste(cx) {
  if (pasteBound || typeof cx?.bind_keys !== "function") return;
  try {
    cx.bind_keys([
      { keystroke: "secondary-v", action: PASTE_ACTION, context: `${PASTE_CONTEXT} > Input` },
    ]);
    pasteBound = true;
  } catch {
    /* the box's own paste stays, and paste_other still attaches an image */
  }
}

// "/" commands (docs/protocol.md, commands; the helper lists them for Claude Code, Codex, pi and agy, and none for
// other agents): while the text is "/" and a name with no space, a
// list of the agent's commands shows above the box; after "/model " (a built-in with values) its values. All the
// matches are in the list; SLASH_ROWS show at a time, and the window follows the pick (↑ ↓ stop at the ends, no
// wrap) or the wheel. Tab or Enter completes, Esc closes.
// The box takes ↑ ↓ and Tab itself (as ⌘V), so they are bound under a key context the box's wrapper has only while
// the list shows: without the list they move the cursor as before. Only full names go out: Claude Code's own "/"
// menu takes the Enter of a part of a name and runs its first match.
export const SLASH_CONTEXT = "BakerySlash";
export const SLASH = {
  up: "bakery_slash_up",
  down: "bakery_slash_down",
  complete: "bakery_slash_complete",
  close: "bakery_slash_close",
};
export const SLASH_ROWS = 8;
const CMDS_MS = 30000; // the list is asked again after this long
let slashBound = false;
/** @param {import("gpui-kit").Context | null | undefined} cx */
function bindSlash(cx) {
  if (slashBound || typeof cx?.bind_keys !== "function") return;
  try {
    cx.bind_keys(
      [
        ["up", SLASH.up],
        ["down", SLASH.down],
        ["tab", SLASH.complete],
        ["escape", SLASH.close],
      ].map(([keystroke, action]) => ({ keystroke, action, context: `${SLASH_CONTEXT} > Input` })),
    );
    slashBound = true;
  } catch {
    /* no keys for the list: a click on a row and Enter still complete */
  }
}

// The name being typed after a leading "/", or null: the text has a space (or is not a "/" name).
/** @param {unknown} text */
export function slashQuery(text) {
  const m = /^\/([^\s]*)$/.exec(String(text ?? ""));
  return m ? m[1] : null;
}

// The commands whose name starts with `query` (any case), in the list's order. All of them: the list scrolls.
/** @param {Cmd[] | null | undefined} list @param {unknown} query */
export function matchCommands(list, query) {
  const q = String(query ?? "").toLowerCase();
  return (list ?? []).filter((c) => String(c.name).toLowerCase().startsWith(q));
}

// A command's values as list items: { name: value, description: label }. A value is a string, or
// { value, label } (the helper's /model lists).
/** @param {unknown} args @returns {Cmd[]} */
export function argItems(args) {
  return (Array.isArray(args) ? args : [])
    .map((x) =>
      x && typeof x === "object"
        ? { name: String(x.value ?? ""), description: x.label ? String(x.label) : "" }
        : { name: String(x) },
    )
    .filter((x) => x.name);
}

// The values that have `query` in their value or label (any case), in the list's order: a model can be found by a
// part of its name ("sonnet", "flash").
/** @param {Cmd[]} items @param {unknown} query */
export function matchArgs(items, query) {
  const q = String(query ?? "").toLowerCase();
  return items.filter(
    (x) => x.name.toLowerCase().includes(q) || (x.description ?? "").toLowerCase().includes(q),
  );
}

// "/<name> <part>" (one space, no other): the command and the part of a value typed after it; else null.
/** @param {unknown} text */
export function argQuery(text) {
  const m = /^\/([^\s]+) ([^\s]*)$/.exec(String(text ?? ""));
  return m ? { name: m[1], query: m[2] } : null;
}

// A screen command sent bare ("/model", spaces trimmed) opens a screen in the terminal the chat cannot show: why it is
// not sent, or null. `list`: the agent's commands (a listed screen takes a value); `screens`: the names the helper
// left out (they take none). The helper's `send` checks the same and builds the same text (commands.rs).
/** @param {Cmd[] | null | undefined} list @param {string[] | null | undefined} screens @param {unknown} text */
export function screenNote(list, screens, text) {
  const m = /^\/(\S+)$/.exec(String(text ?? "").trim());
  if (!m) return null;
  const name = m[1];
  if ((screens ?? []).includes(name))
    return `/${name} opens a screen in the terminal. Use it there.`;
  const c = (list ?? []).find((x) => x.name === name && x.screen);
  if (!c) return null;
  const example = argItems(c.args)[0]?.name || c.hint || "";
  return `/${name} opens a menu in the terminal. Add a value, like /${name} ${example}.`;
}

// The first shown row so that `pick` is shown, from the window's last top. Keeps the window still while it can.
/** @param {number} top @param {number} pick @param {number} n @param {number} [rows] */
export function windowTop(top, pick, n, rows = SLASH_ROWS) {
  let t = Math.max(0, Math.min(top, Math.max(0, n - rows)));
  if (pick < t) t = pick;
  else if (pick >= t + rows) t = pick - rows + 1;
  return t;
}
const ROW_PX = 30; // a list row; the wheel moves the window a row per ROW_PX

// What `paste-image` found to attach: copied files, else the saved image. Empty: paste the text.
/** @param {Record<string, any>[]} lines @returns {string[]} */
export function pastedFiles(lines) {
  const files = lines.find((l) => l.type === "files")?.paths;
  if (Array.isArray(files) && files.some(Boolean))
    return files.filter((p) => typeof p === "string" && p);
  const image = lines.find((l) => l.type === "image")?.path;
  return image ? [image] : [];
}

// Enter in the box puts a new line at the cursor (over a selection) before it reports the submit, so in the
// middle of the text that line went out. `before` is the text just before the key: when `now` is `before` with
// one span turned into "\n", the text to send is `before`. Anything else is sent as it is.
/** @param {string} now @param {unknown} before */
export function withoutEnter(now, before) {
  if (typeof before !== "string" || now === before) return now;
  let i = 0;
  while (i < now.length && i < before.length && now[i] === before[i]) i++;
  let j = 0;
  while (
    j < now.length - i &&
    j < before.length - i &&
    now[now.length - 1 - j] === before[before.length - 1 - j]
  )
    j++;
  return now.slice(i, now.length - j) === "\n" ? before : now;
}

export class Composer {
  // Set later than the constructor, or lazily: declared here for the type only.
  /** @type {Set<string> | undefined} the logs whose window size was asked */
  asked;
  /** @type {string | null} */
  slashClosed;
  /** @type {Map<string, any> | undefined} address → the context bar's numbers */
  contexts;
  /** Set by the chat: true when the reply answered a waiting question, a note when it cannot, else false.
   *  @type {((text: string, cx: import("gpui-kit").Context) => boolean | string) | undefined} */
  onReply;

  // One input box, made here: herdr-app does not let a view make input state while it draws.
  // Each agent's unsent text and files are kept in `drafts` and swapped in when the agent changes.
  /** @param {import("gpui-kit").Context} _cx */
  constructor(_cx) {
    this.input = TextareaState.new({ placeholder: "Reply to the agent", rows: 1 });
    this.input.set_auto_grow?.(1, 8);
    bindPaste(_cx);
    bindSlash(_cx);
    // A paste that found no text, when the binding above is missing: the clipboard's image, if any.
    this.input.on("paste_other", (_e, cx) => cx.spawn((cx) => this.paste(cx, undefined)));
    // Enter sends. On Shift+Enter the box puts the new line in itself (at the cursor, over a selection);
    // the submit with shift only reports it, so do nothing here. Adding "\n" here gives two new lines.
    this.input.on("submit", (e, cx) => {
      if (e?.shift) return;
      cx.spawn((cx) => this.submit(cx));
    });
    /** @type {boolean} */
    this.empty = true;
    // The last two texts the box reported, so a submit knows the text before Enter's new line (the box
    // reports that line's change before or after the submit).
    /** @type {string[]} */
    this.typed = ["", ""];
    this.input.on("change", (_e, cx) => {
      const v = this.input.value();
      if (v !== this.typed[1]) this.typed = [this.typed[1], v];
      const e = !v.trim();
      if (e !== this.empty) {
        this.empty = e;
        cx.notify();
      }
      if (this.slashClosed !== null && v !== this.slashClosed) this.slashClosed = null;
      this.pick = 0;
      this.top = 0;
      this.wheel = 0;
      if (slashQuery(v) !== null || argQuery(v) !== null) cx.spawn((cx) => this.loadCommands(cx));
      cx.notify();
    });
    /** @type {Map<string, { at: number, list: Cmd[], screens: string[] }>} */
    this.cmds = new Map(); // address → { at, list } of a Claude Code agent's "/" commands
    this.cmdsBusy = false;
    /** @type {import("herdr").AgentInfo | null} */
    this.agent = null; // the agent the box is for (its kind decides the list)
    this.pick = 0; // the chosen match of the list
    this.top = 0; // the first shown match
    this.wheel = 0; // wheel pixels not yet a whole row
    /** @type {string | null} */
    this.slashClosed = null; // the text Esc closed the list at
    /** @type {Map<string | null, { text: string, files: string[] }>} */
    this.drafts = new Map(); // address → { text, files } of agents not shown
    /** @type {string | null} */
    this.address = null;
    // address → { agent, path } the chat showed last (set by the chat); send is bound to it.
    /** @type {((address: string) => { agent?: string | null, path?: string | null } | null | undefined) | null} */
    this.seen = null;
    // (address, cx): the send found a new conversation of the same agent; the chat reads its feed again (set by the chat).
    /** @type {((address: string, cx: import("gpui-kit").Context) => unknown) | null} */
    this.onNewConversation = null;
    /** @type {string[]} */
    this.files = [];
    this.sending = false;
    /** @type {{ text: string, bad: boolean } | null} */
    this.note = null; // { text, bad } under the box, after a send
    /** @type {Map<string, Record<string, any> | null>} */
    this.status = new Map(); // address → status line
    this.statusAt = 0;
    this.statusBusy = false;
  }

  // Sets the box's text from here (no change report counts on it).
  /** @param {string} v */
  setText(v) {
    this.input.set_value(v);
    this.typed = [v, v];
  }

  // Shows `agent`'s draft in the box. Safe while drawing: it only sets values.
  /** @param {import("herdr").AgentInfo | null | undefined} agent */
  box(agent) {
    this.agent = agent ?? null;
    const a = agent?.address ?? null;
    if (a !== this.address) {
      if (this.address)
        this.drafts.set(this.address, { text: this.input.value(), files: this.files });
      const d = (a && this.drafts.get(a)) || { text: "", files: [] };
      this.drafts.delete(a);
      this.setText(d.text);
      this.files = d.files;
      this.empty = !d.text.trim();
      this.address = a;
      this.note = null;
      this.statusAt = 0;
    }
    return a ? this : null;
  }

  // Asks the helper for the shown agent's commands (at most every CMDS_MS), if it has `commands`. An agent it lists
  // none for gets an empty list: no list shows.
  /** @param {import("gpui-kit").Context} cx */
  async loadCommands(cx) {
    const a = this.address;
    if (!a || !this.agent || this.cmdsBusy) return;
    const had = this.cmds.get(a);
    if (had && Date.now() - had.at < CMDS_MS) return;
    this.cmdsBusy = true;
    try {
      if (!(await hasCommand("commands"))) return;
      const r = await repository.commands(a);
      const line = r.error ? null : r.lines.find((l) => l.type === "commands");
      const list = r.error ? (had?.list ?? []) : (line?.commands ?? []);
      const screens = r.error ? (had?.screens ?? []) : (line?.screens ?? []);
      this.cmds.set(a, { at: Date.now(), list, screens });
      cx.notify();
    } finally {
      this.cmdsBusy = false;
    }
  }

  // The list to show now: { kind, query, items, pick, top, cmd } or null. `kind` "cmd": commands for "/<part>";
  // "arg": the values of `cmd` for "/<cmd> <part>" (items are { name: value, description: label }).
  slash() {
    const v = this.input.value();
    return v === this.slashClosed ? null : this.slashFor(v);
  }

  /** @param {string} v @returns {SlashState | null} */
  slashFor(v) {
    if (!this.agent || !this.address) return null;
    const list = this.cmds.get(this.address)?.list ?? [];
    let kind = "cmd",
      query = slashQuery(v),
      items,
      cmd = null;
    if (query !== null) items = matchCommands(list, query);
    else {
      const a = argQuery(v);
      cmd = a && list.find((c) => c.name === a.name && Array.isArray(c.args) && c.args.length);
      if (!cmd) return null;
      kind = "arg";
      query = /** @type {{ name: string, query: string }} */ (a).query;
      items = matchArgs(argItems(cmd.args), query);
    }
    if (!items.length) return null;
    const pick = Math.min(this.pick, items.length - 1);
    return { kind, query, items, pick, top: windowTop(this.top, pick, items.length), cmd };
  }

  // A command: "/<name> " (whole, and the space closes the list or opens its values). A value: "/<cmd> <value>".
  /** @param {SlashState} s @param {Cmd} item @param {import("gpui-kit").Context | null | undefined} cx */
  complete(s, item, cx) {
    this.setText(
      s.kind === "arg" ? `/${/** @type {Cmd} */ (s.cmd).name} ${item.name}` : `/${item.name} `,
    );
    this.empty = false;
    this.pick = 0;
    this.top = 0;
    this.wheel = 0;
    this.slashClosed = null;
    cx?.notify?.();
  }

  /** @param {string} what @param {import("gpui-kit").Context} cx */
  slashKey(what, cx) {
    const s = this.slash();
    if (!s) return;
    if (what === "up") this.pick = Math.max(0, s.pick - 1);
    else if (what === "down") this.pick = Math.min(s.items.length - 1, s.pick + 1);
    else if (what === "complete") return this.complete(s, s.items[s.pick], cx);
    else if (what === "close") this.slashClosed = this.input.value();
    this.top = windowTop(s.top, this.pick, s.items.length);
    cx.notify();
  }

  // Wheel or trackpad over the list: the window moves a row per ROW_PX (small steps add up), and the pick stays on
  // a shown row.
  /** @param {any} e @param {import("gpui-kit").Context} cx */
  slashWheel(e, cx) {
    const s = this.slash();
    if (!s || s.items.length <= SLASH_ROWS) return;
    this.wheel -= Number(e?.delta?.y) || 0; // y > 0: up
    const rows = Math.trunc(this.wheel / ROW_PX);
    if (!rows) return;
    this.wheel -= rows * ROW_PX;
    this.top = Math.max(0, Math.min(s.items.length - SLASH_ROWS, s.top + rows));
    this.pick = Math.max(this.top, Math.min(this.top + SLASH_ROWS - 1, s.pick));
    cx.notify();
  }

  /** @param {import("gpui-kit").Context} cx */
  async pollStatus(cx) {
    const a = this.address;
    if (!a || this.statusBusy || Date.now() - this.statusAt < STATUS_MS) return;
    this.statusBusy = true;
    this.statusAt = Date.now();
    try {
      const r = await repository.status(a);
      const line = r.error ? null : (r.lines.find((l) => l.type === "status") ?? null);
      const before = JSON.stringify(this.status.get(a) ?? null);
      this.status.set(a, line);
      if (JSON.stringify(line) !== before) cx.notify();
      // The context window's fill, from the agent's log (the chat knows its path).
      const path = this.seen?.(a)?.path ?? null;
      const ctx = await contextOf(path).catch(() => null);
      // The window's real size, once per session, from Claude Code's /context (no model call).
      if (path && shared(`bakers.ctx.window.${path}`) == null && !this.asked?.has(path)) {
        this.asked ??= new Set();
        this.asked.add(path);
        cwdOf(path)
          .then((cwd) => contextReport(path, cwd))
          .then((/** @type {Record<string, any> | null} */ rep) => {
            if (rep && !rep.error) {
              setShared(`bakers.ctx.window.${path}`, rep.window);
              cx.notify();
            }
          })
          .catch(() => null);
      }
      this.contexts ??= new Map();
      if (JSON.stringify(ctx) !== JSON.stringify(this.contexts.get(a) ?? null)) {
        this.contexts.set(a, ctx);
        cx.notify();
      }
    } finally {
      this.statusBusy = false;
    }
  }

  /** @param {string[] | null | undefined} paths @param {import("gpui-kit").Context} cx */
  addFiles(paths, cx) {
    const add = [...new Set(paths || [])].filter((p) => p && !this.files.includes(p));
    if (!add.length) return;
    this.files = this.files.concat(add);
    this.note = null;
    cx.notify();
  }

  // ⌘V: copied files (Finder) are attached like picked files; plain text is typed at the cursor, also with a
  // picture beside it (spreadsheet cells); an image alone (a screenshot, a browser's Copy Image) is attached.
  // The sidecar decides (paste-image). `text` is the clipboard's text when the key was pressed. A broken
  // sidecar still lets text paste.
  /** @param {import("gpui-kit").Context} cx @param {string | undefined} text */
  async paste(cx, text) {
    const a = this.address;
    const r = await commands.pasteImage();
    if (this.address !== a) return;
    const files = r.error ? [] : pastedFiles(r.lines);
    if (files.length) return this.addFiles(files, cx);
    if (text) {
      this.input.replace(text);
      const v = this.input.value();
      this.typed = [v, v];
      this.empty = !v.trim();
    } else if (r.error) this.note = { text: r.error.message, bad: true };
    cx.notify();
  }

  /** @param {import("gpui-kit").Context} cx */
  async attach(cx) {
    const r = await chooseFiles();
    if (r.error) this.note = { text: r.error, bad: true };
    this.addFiles(r.files, cx);
    cx.notify();
  }

  /** @param {import("gpui-kit").Context} cx */
  async submit(cx) {
    const a = this.address;
    if (this.sending || !a) return;
    const now = this.input.value();
    const text = withoutEnter(now, now === this.typed[1] ? this.typed[0] : this.typed[1]).replace(
      /\s+$/,
      "",
    );
    if (!text.trim() && !this.files.length) {
      this.setText("");
      return;
    }
    // A question waits (its card above the box): the reply is its own answer; the box itself would hit the picker.
    const took = this.files.length ? false : this.onReply?.(text, cx);
    if (took === true) {
      this.setText("");
      this.note = null;
      cx.notify();
      return;
    }
    if (typeof took === "string") {
      this.setText(text);
      this.note = { text: took, bad: true };
      cx.notify();
      return;
    }
    // A screen command alone ("/model", "/status"): not sent; the text stays for a value to be added.
    const had = this.cmds.get(a);
    const blocked = this.files.length ? null : screenNote(had?.list, had?.screens, text);
    if (blocked) {
      this.setText(text);
      this.note = { text: blocked, bad: true };
      cx.notify();
      return;
    }
    // The list shows and the name is not whole yet: Enter completes it (a part of a name would run another command).
    const s = text !== this.slashClosed ? this.slashFor(text) : null;
    if (s && !s.items.some((c) => c.name === s.query)) return this.complete(s, s.items[s.pick], cx);
    const files = this.files;
    this.sending = true;
    this.note = null;
    this.setText("");
    this.files = [];
    cx.notify();
    try {
      const r = await commands.send(a, withFiles(text, files), files, this.seen?.(a) ?? null);
      const done = r.lines.find((l) => l.type === "done");
      const moved = agentChanged(done),
        fresh = newConversation(done);
      // Only "sent" and "unconfirmed" (it may still arrive) mean the text went out; any other result did not send.
      if (r.error || !done || (done.result !== "sent" && done.result !== "unconfirmed")) {
        // Put the text back, unless the box moved to another agent or something new was typed.
        if (this.address === a && !this.input.value()) {
          this.setText(text);
          this.files = files;
        } else if (this.address !== a) this.drafts.set(a, { text, files });
        this.note = {
          text: fresh
            ? NEW_CONVERSATION
            : moved
              ? AGENT_CHANGED
              : (r.error?.message ?? done?.message) || "The message was not sent.",
          bad: true,
        };
        if (fresh) this.onNewConversation?.(a, cx);
      } else if (done.result === "unconfirmed") {
        this.note = { text: "Sent. The agent did not confirm it yet.", bad: false };
      }
    } finally {
      this.sending = false;
      cx.notify();
    }
  }

  /** @param {import("herdr").AgentInfo | null | undefined} agent @param {import("../../ui/theme.js").Theme} t */
  render(agent, t) {
    const tags = tagsFor(agent, agent ? this.status.get(agent.address) : null);
    const b = this.box(agent);
    if (!b) return div();
    // `row` and `more` run only for a shown list.
    const s = /** @type {SlashState} */ (this.slash());
    const shown = s ? s.items.slice(s.top, s.top + SLASH_ROWS) : [];
    /** @param {Cmd} c @param {number} j */
    const row = (c, j) =>
      h_flex()
        .id(`slash-${s.top + j}`)
        .w_full()
        .h(ROW_PX)
        .px(10)
        .gap(10)
        .items_center()
        .rounded(8)
        .when(s.top + j === s.pick, (el) => el.bg(t.hover))
        .hover((st) => st.bg(t.hover))
        .on_click((_e, cx) => this.complete(s, c, cx))
        .child(
          div()
            .flex_none()
            .text_size(13)
            .font_semibold()
            .text_color(t.foreground)
            .child(s.kind === "arg" ? c.name : `/${c.name}`),
        )
        .when(Boolean(c.hint), (el) =>
          el.child(
            div()
              .flex_none()
              .text_size(12)
              .text_color(t.dim)
              .child(/** @type {string} */ (c.hint)),
          ),
        )
        .child(
          div()
            .flex_1()
            .min_w(0)
            .truncate()
            .text_size(12)
            .text_color(t.muted)
            .child(c.description || ""),
        )
        // Sent bare, it opens a screen in the terminal (a picker, settings): it goes out only with a value.
        .when(Boolean(c.screen), (el) =>
          el.child(div().flex_none().text_size(11).text_color(t.dim).child("needs a value")),
        );
    const more =
      s && s.items.length > SLASH_ROWS
        ? div()
            .id("slash-more")
            .w_full()
            .px(10)
            .pt(2)
            .text_size(11)
            .text_color(t.dim)
            .child(`${s.top + 1}–${s.top + shown.length} of ${s.items.length}`)
        : null;
    const empty = !b.input.value().trim() && !b.files.length;
    /** @param {string} p @param {number} i */
    const fileChip = (p, i) =>
      h_flex()
        .id(`file-${i}`)
        .h(24)
        .pl(8)
        .pr(4)
        .gap(4)
        .items_center()
        .rounded(8)
        .bg(t.chrome)
        .text_size(12)
        .text_color(t.foreground)
        .child(div().max_w(180).truncate().child(base(p)))
        .child(
          div()
            .id(`file-x-${i}`)
            .size(16)
            .flex()
            .items_center()
            .justify_center()
            .rounded(4)
            .text_color(t.muted)
            .hover((s) => s.bg(t.hover))
            .on_click((_e, cx) => {
              this.files = this.files.filter((f) => f !== p);
              cx.notify();
            })
            .child("×"),
        );
    // Tern's reply box: the context strip above, a dark rounded box, the pickers and send inside.
    const ctx = agent ? (this.contexts?.get(agent.address) ?? null) : null;
    const modelTag = tags.find((x) => x.kind === "model");
    const effortTag = tags.find((x) => x.kind === "effort");
    const cwdTag = tags.find((x) => x.kind === "cwd");
    const costTag = tags.find((x) => x.kind === "cost");
    const address = agent?.address ?? null;
    const isClaude =
      /claude/i.test(agent?.program?.name ?? agent?.app ?? "") ||
      /claude/i.test(modelTag?.text ?? ctx?.model ?? "");
    const model = shared(`bakers.pick.model.${address}`) ?? ctx?.model ?? modelTag?.text ?? null;
    const effort = shared(`bakers.pick.effort.${address}`) ?? effortTag?.text ?? "default";
    const boxBg = t.raised; // the theme's raised surface, as the chat's bubbles and cards
    /** @param {string} id @param {import("gpui-kit").Element} child @param {import("../../shell/state.js").MenuItem[]} items */
    const pill = (id, child, items) =>
      h_flex()
        .id(id)
        .h(32)
        .px(12)
        .gap(6)
        .items_center()
        .flex_none()
        .rounded(16)
        .bg(t.chrome)
        .border(1)
        .border_color(t.border)
        .hover((x) => x.bg(t.hover))
        .cursor_pointer()
        .on_click(() => {
          if (items?.length) openMenu(items);
        })
        .child(child);
    const modelItems =
      isClaude && address
        ? MODELS.map(([id, name]) => ({
            label: name,
            act: "chat.agent-cmd",
            args: { address, kind: "model", value: id, text: `/model ${id}` },
          }))
        : [];
    const effortItems =
      isClaude && address
        ? EFFORTS.map((e) => ({
            label: `Effort: ${e}`,
            act: "chat.agent-cmd",
            args: { address, kind: "effort", value: e, text: `/effort ${e}` },
          }))
        : [];
    // Tern's context bar: the box's top edge fills from the left with the share of the context window in
    // use; the share stands above where the fill ends, the window's size above the right end.
    // The window's size from Claude Code's /context (the overlay reads it); before that, the log's guess.
    const logPath = agent ? (this.seen?.(agent.address)?.path ?? null) : null;
    const knownWindow = logPath
      ? /** @type {number | undefined} */ (shared(`bakers.ctx.window.${logPath}`))
      : null;
    if (ctx && knownWindow) {
      ctx.window = knownWindow;
      ctx.windowText =
        knownWindow >= 1e6 ? `${knownWindow / 1e6}M` : `${Math.round(knownWindow / 1000)}K`;
      ctx.pct = Math.min(100, Math.round((ctx.used / knownWindow) * 100));
    }
    const openCtx = () => {
      if (logPath) openRoute("chat.context", { path: logPath });
    };
    const pct = ctx?.pct ?? 0;
    /** @param {number} p @returns {import("gpui-kit").Length} */
    const span = (p) =>
      /** @type {import("gpui-kit").Length} */ (`${Math.max(0, Math.min(100, p)) * 0.92 + 4}%`); // inside the box's rounded corners
    const strip = div()
      .id("ctx-strip")
      .relative()
      .w_full()
      .max_w(800)
      .h(18)
      .cursor_pointer()
      .on_click(() => openCtx())
      .when(Boolean(ctx), (el) =>
        el
          .child(
            div()
              .absolute()
              .bottom(0)
              .left(span(pct))
              .ml(-14)
              .text_size(11.5)
              .text_color(t.muted)
              .tooltip(`${ctx.usedText} of ${ctx.windowText} tokens in the context window`)
              .child(`${pct}%`),
          )
          .child(
            div()
              .absolute()
              .bottom(0)
              .right(22)
              .text_size(11.5)
              .text_color(t.muted)
              .child(ctx.windowText),
          ),
      );
    const fill = div()
      .id("ctx-fill")
      .absolute()
      .top(-1)
      .left("4%")
      .h(2)
      .rounded(1)
      .bg(t.muted)
      .w(`${Math.max(0.5, pct * 0.92)}%`);
    return v_flex()
      .id("composer")
      .w_full()
      .px(16)
      .pb(14)
      .pt(18)
      .gap(6)
      .items_center()
      .key_context(PASTE_CONTEXT)
      .on_action(PASTE_ACTION, (_e, cx) => {
        const text = cx.read_from_clipboard?.();
        cx.spawn((cx) => this.paste(cx, text));
      })
      .when(Boolean(s), (el) =>
        el.child(
          v_flex()
            .id("slash")
            .w_full()
            .max_w(800)
            .p(4)
            .gap(0)
            .rounded(12)
            .bg(t.raised)
            .border(1)
            .border_color(t.border)
            .shadow_sm()
            .on_scroll_wheel((e, cx) => this.slashWheel(e, cx))
            .children(shown.map(row))
            .when(Boolean(more), (l) =>
              l.child(/** @type {import("gpui-kit").NativeElement} */ (more)),
            ),
        ),
      )
      .when(setting("status_row") !== "hide", (el) => el.child(strip))
      .child(
        v_flex()
          .id("box")
          .relative()
          .w_full()
          .max_w(800)
          .rounded(24)
          .bg(boxBg)
          .border(1)
          .border_color(t.border)
          .shadow_sm()
          .px(18)
          .pt(14)
          .pb(10)
          .gap(10)
          .when(Boolean(ctx) && setting("status_row") !== "hide", (el) => el.child(fill))
          .when(this.files.length > 0, (el) =>
            el.child(h_flex().gap(6).flex_wrap().children(this.files.map(fileChip))),
          )
          .child(
            div()
              .id("slash-keys")
              .w_full()
              .text_size(16)
              .when(Boolean(s), (el) => el.key_context(SLASH_CONTEXT))
              .on_action(SLASH.up, (_e, cx) => this.slashKey("up", cx))
              .on_action(SLASH.down, (_e, cx) => this.slashKey("down", cx))
              .on_action(SLASH.complete, (_e, cx) => this.slashKey("complete", cx))
              .on_action(SLASH.close, (_e, cx) => this.slashKey("close", cx))
              .child(Textarea.new(b.input).w_full()),
          )
          .child(
            h_flex()
              .gap(8)
              .items_center()
              .when(Boolean(model) || modelItems.length > 0, (el) =>
                el.child(
                  pill(
                    "pick-model",
                    h_flex()
                      .gap(6)
                      .items_center()
                      .child(div().text_size(13.5).text_color(t.accent).child(modelName(model)))
                      .when(modelItems.length > 0, (x) =>
                        x.child(svg(flockIcon("chevron-down")).size(11).text_color(t.muted)),
                      ),
                    modelItems,
                  ),
                ),
              )
              .when(effortItems.length > 0, (el) =>
                el.child(
                  pill(
                    "pick-effort",
                    h_flex()
                      .gap(6)
                      .items_center()
                      .child(div().text_size(12.5).text_color(t.muted).child(`Effort ${effort}`))
                      .child(svg(flockIcon("chevron-down")).size(11).text_color(t.muted)),
                    effortItems,
                  ),
                ),
              )
              .when(Boolean(cwdTag), (el) =>
                el.child(
                  h_flex()
                    .gap(5)
                    .items_center()
                    .min_w(0)
                    .text_size(12.5)
                    .text_color(t.muted)
                    .child(svg(flockIcon("folder")).size(12))
                    .child(
                      div()
                        .max_w(220)
                        .truncate()
                        .font_family("Menlo")
                        .child(/** @type {Tag} */ (cwdTag).text),
                    ),
                ),
              )
              .child(div().flex_1())
              .when(Boolean(costTag), (el) =>
                el.child(
                  div()
                    .text_size(12)
                    .text_color(t.dim)
                    .font_family("Menlo")
                    .child(/** @type {Tag} */ (costTag).text),
                ),
              )
              .when(canPick(), (el) =>
                el.child(
                  div()
                    .id("attach")
                    .size(30)
                    .flex_none()
                    .flex()
                    .items_center()
                    .justify_center()
                    .rounded(15)
                    .text_color(t.muted)
                    .hover((x) => x.bg(t.hover).text_color(t.foreground))
                    .on_click((_e, cx) => cx.spawn((cx) => this.attach(cx)))
                    .child(svg(flockIcon("plus")).size(15)),
                ),
              )
              .when(Boolean(voiceProvider()), (el) =>
                el.child(
                  div()
                    .id("mic")
                    .size(30)
                    .flex_none()
                    .flex()
                    .items_center()
                    .justify_center()
                    .rounded(15)
                    .tooltip(`${voiceProvider()?.name}: ${isListening() ? "stop" : "dictate"}`)
                    .bg(isListening() ? t.blocked : t.chrome)
                    .text_color(isListening() ? t.background : t.muted)
                    .hover((x) => x.text_color(t.foreground))
                    .on_click((_e, cx) =>
                      cx.spawn(async (cx) => {
                        await toggleVoice(() => b.input.focus());
                        cx.notify();
                      }),
                    )
                    .child(svg(flockIcon("mic")).size(14)),
                ),
              )
              .child(
                div()
                  .id("send")
                  .size(38)
                  .flex_none()
                  .flex()
                  .items_center()
                  .justify_center()
                  .rounded(19)
                  .bg(empty || this.sending ? t.raised : t.accent)
                  .text_color(
                    empty || this.sending
                      ? t.muted
                      : String(t.background).length > 7
                        ? "#0b0f14"
                        : t.background,
                  )
                  .on_click((_e, cx) => cx.spawn((cx) => this.submit(cx)))
                  .child(
                    this.sending
                      ? svg(flockIcon("spinner")).size(13).spin(SPIN_MS)
                      : svg(flockIcon("send")).size(15),
                  ),
              ),
          ),
      )
      .when(Boolean(this.note), (el) =>
        el.child(
          div()
            .id("send-note")
            .w_full()
            .max_w(800)
            .text_size(12)
            .text_color(
              /** @type {{ text: string, bad: boolean }} */ (this.note).bad ? t.blocked : t.muted,
            )
            .child(/** @type {{ text: string, bad: boolean }} */ (this.note).text),
        ),
      );
  }
}
