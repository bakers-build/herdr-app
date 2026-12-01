// bk/data: the bakers tickets the prototype shows: the open tickets on my conductors (scope "mine")
// or every open ticket I can read (scope "all"), each with project, labels, attention, its active
// run and the run's live terminal. One load for every copy of every mod: the result goes to
// shared(KEY) (the Ask mod reads it too), and a lock in shared() spaces the loads.
import {
  shared,
  setShared,
  terminals,
  exec,
  agents as herdrAgents,
  panes as herdrPanes,
  spaces as herdrSpaces,
  run as herdrRun,
} from "herdr";
import { showAgent as showChat, showScreen, showTab, KEY_DETAIL } from "../state.js";
import { findLog } from "./transcript.js";
import { run } from "./cli.js";
import { me, search } from "./api.js";
import { setting } from "../config.js";

export const KEY = "bakers.tickets";
export const KEY_SCOPE = "bakers.scope"; // "mine" (default) | "all"
// Not "bakers.project": the bakers mod keeps its own current project there (cmd-K palette).
export const KEY_PROJECT = "flockbook.tickets.project"; // a project uuid, or null for every project
const KEY_LOCK = "bakers.tickets.loading"; // when the load under way started (ms)
const EVERY_MS = 20000;
const STALE_LOCK_MS = 15000; // a load stranded by a mod reload frees the lock after this
const ATTENTION = ["question", "plan_ready", "review"];
const ALL_LIMIT = 100;

export const scope = () =>
  (shared(KEY_SCOPE) ?? setting("bakers_scope")) === "all" ? "all" : "mine";
// Two sets: "mine" (KEY) feeds the sidebar, Needs you, the switcher and the Ask mod, always; "all"
// (KEY_ALL) only the Tickets list while its scope is All tickets.
export const KEY_ALL = "bakers.tickets.all";
/** @param {string} which */
const keyOf = (which) => (which === "all" ? KEY_ALL : KEY);
/** @param {string} [which]
 *  @returns {import("../types.js").TicketData | null} */
export const data = (which = "mine") =>
  /** @type {import("../types.js").TicketData | null} */ (shared(keyOf(which)) ?? null);

/** ticket_search through the CLI. @param {any} args */
const searchTool = (args) =>
  run(["tools", "tool_api__bakers_ticket_search", "--data", JSON.stringify(args)], "ticket_search");

/** @type {string | null} */
let meCache = null;
async function whoAmI() {
  if (!meCache) meCache = await me();
  return meCache;
}

/** The live run terminal of a ticket on this computer or a connected machine, else null.
 *  @param {string} identifier
 *  @returns {import("../types.js").RunTerminal | null} */
export function runTerminalOf(identifier) {
  const t = terminals().find(
    (x) => x?.state === "live" && x?.labels?.["bakers.ticket"] === identifier,
  );
  return t
    ? { address: t.address, status: t.status ?? null, run: t.labels?.["bakers.run"] ?? null }
    : null;
}

/** @param {string | number | null | undefined} v */
const toMs = (v) =>
  v == null ? null : typeof v === "number" ? (v < 1e12 ? v * 1000 : v) : Date.parse(v) || null;

/** One load, written to shared(KEY). @param {string} [which] */
export async function load(which = "mine") {
  const mine = which === "mine";
  const uid = await whoAmI();
  const base = { closed: false, ...(mine && uid ? { conductor_owner: [uid] } : {}) };
  const ticketQuery = {
    include: ["project_id", "labels", "ticket_type"],
    fields: {
      "bb_ticket--bb_ticket": [
        "identifier",
        "title",
        "state",
        "labels",
        "frozen",
        "changed",
        "assignee_name",
        "ticket_type",
        "project_id",
        "claim_machine",
        "branch_name",
      ],
      "bb_project--bb_project": ["name", "key"],
    },
    sort: "-changed",
  };
  // Everything at once: the attention searches (one per value, through the CLI: the slow part), the
  // tickets and their open runs. "mine" needs the identifiers from the search first.
  const runFields = {
    "bb_run--bb_run": ["state", "agent", "started_at", "drupal_internal__id", "ticket_id"],
  };
  /** @param {string[]} ids */
  const runsOf = (ids) =>
    ids.length
      ? search("bb_run", "bb_run", {
          filter: [
            ["ticket_id.identifier", "IN", ids],
            ["closed", "=", false],
          ],
          fields: runFields,
          limit: 50,
          all: true,
        })
      : Promise.resolve([]);
  const attnP = Promise.all(
    ATTENTION.map((a) =>
      searchTool({ filters: { ...base, attention: [a] } }).then((r) => [a, r?.tickets ?? []]),
    ),
  );
  let ticketsP, runsP;
  if (mine) {
    const idsP = searchTool({ filters: base }).then((r) =>
      (r?.tickets ?? []).map((/** @type {any} */ t) => t.identifier),
    );
    ticketsP = idsP.then((ids) =>
      ids.length
        ? search("bb_ticket", "bb_ticket", {
            ...ticketQuery,
            filter: [["identifier", "IN", ids]],
            limit: 50,
            all: true,
          })
        : [],
    );
    runsP = idsP.then(runsOf);
  } else {
    ticketsP = search("bb_ticket", "bb_ticket", {
      ...ticketQuery,
      filter: [["closed", "=", false]],
      limit: ALL_LIMIT,
    });
    runsP = search("bb_run", "bb_run", {
      filter: [["closed", "=", false]],
      fields: runFields,
      limit: 50,
      all: true,
    });
  }
  const [attn, tickets, runs] = await Promise.all([attnP, ticketsP, runsP]);
  const attentionOf = new Map();
  for (const [a, rows] of attn)
    for (const t of rows) if (!attentionOf.has(t.identifier)) attentionOf.set(t.identifier, a);
  const runOf = new Map();
  const byUuid = new Map(tickets.map((t) => [t.id, t.identifier]));
  for (const r of runs) {
    const id = byUuid.get(r.ticket_id?.id);
    if (id && !runOf.has(id))
      runOf.set(id, {
        number: r.drupal_internal__id ?? null,
        state: r.state,
        started: toMs(r.started_at),
        agent: r.agent ?? null,
      });
  }
  const rows = tickets.map((t) => ({
    identifier: t.identifier,
    uuid: t.id,
    title: t.title,
    state: t.state,
    type: t.ticket_type?.name ?? null,
    project: { id: t.project_id?.id ?? null, name: t.project_id?.name ?? t.project_id?.key ?? "?" },
    labels: (t.labels ?? []).map((/** @type {any} */ l) => l?.name).filter(Boolean),
    frozen: Boolean(t.frozen),
    changed: toMs(t.changed),
    assignee: t.assignee_name ?? null,
    branch: t.branch_name ?? null,
    attention: attentionOf.get(t.identifier) ?? null,
    run: runOf.get(t.identifier) ?? null,
    terminal: null, // filled live by withTerminals(): terminals change faster than the loads
  }));
  setShared(keyOf(which), { at: Date.now(), me: { uuid: uid }, scope: which, rows, error: null });
}

/** Loads now unless a load is under way (another copy's included). @param {boolean} [force] @param {string} [which] */
export async function refresh(force = false, which = "mine") {
  const lockKey = `${KEY_LOCK}.${which}`;
  const lock = /** @type {number | undefined} */ (shared(lockKey));
  if (lock && Date.now() - lock < STALE_LOCK_MS) return;
  const d = data(which);
  if (!force && d && Date.now() - d.at < EVERY_MS) return;
  setShared(lockKey, Date.now());
  try {
    await load(which);
  } catch (/** @type {any} */ e) {
    const prev = data(which);
    setShared(keyOf(which), {
      ...(prev ?? { rows: [] }),
      at: Date.now(),
      error: String(e?.message ?? e),
    });
  } finally {
    setShared(lockKey, null);
  }
}

// Runs that a conductor started in the herdr CLI (executor addon-herdr), not in this app: their
// agents' status from `herdr agent list`, matched to a ticket by the worktree folder = its branch.
const KEY_CLI = "bakers.cli";
const KEY_CLI_AT = "bakers.cli.at";
export async function loadCli() {
  const at = /** @type {number | undefined} */ (shared(KEY_CLI_AT));
  if (at && Date.now() - at < 4000) return;
  setShared(KEY_CLI_AT, Date.now());
  try {
    const r = await exec("herdr", ["agent", "list"], { timeout: 8000 });
    const agents = JSON.parse(r.stdout || "{}")?.result?.agents ?? [];
    setShared(
      KEY_CLI,
      agents.map((/** @type {any} */ a) => ({
        pane: a.pane_id,
        status: a.agent_status,
        cwd: a.cwd ?? "",
      })),
    );
  } catch {
    /* no herdr CLI: no CLI runs */
  }
}
/** @param {import("../types.js").Row} r
 *  @returns {import("../types.js").CliAgent | null} */
export function cliOf(r) {
  if (!r.branch) return null;
  return (
    /** @type {import("../types.js").CliAgent[]} */ (shared(KEY_CLI) ?? []).find((a) =>
      a.cwd.endsWith(`/${r.branch}`),
    ) ?? null
  );
}

/** Every view calls this once: it keeps the data fresh while any copy is alive.
 *  @param {import("gpui-kit").Context} cx */
export function startData(cx) {
  cx.spawn(() => refresh());
  cx.spawn(() => loadCli());
  cx.timer.every(300, () => focusPending());
  cx.timer.every(5000, (cx2) => {
    cx2.spawn(() => refresh());
    cx2.spawn(() => loadCli());
    cx2.notify();
  });
}

// The Tickets list's scope; the other views stay on "mine".
/** @param {string} s */
export function setScope(s) {
  setShared(KEY_SCOPE, s);
  setShared(KEY_PROJECT, null);
  if (s === "all") void refresh(true, "all");
}

/** One ticket's row from either set, else null. @param {string} id */
export const findRow = (id) =>
  rows({ project: null }).find((x) => x.identifier === id) ??
  rows({ project: null, which: "all" }).find((x) => x.identifier === id) ??
  null;

/** The rows with their live terminal, attention first, then running, then by change.
 *  @param {{ project?: string | null, which?: string }} [opts]
 *  @returns {import("../types.js").Row[]} */
export function rows({
  project = /** @type {string | null | undefined} */ (shared(KEY_PROJECT)) ?? null,
  which = "mine",
} = {}) {
  const d = data(which);
  const out = (d?.rows ?? [])
    .filter((r) => !project || r.project.id === project)
    .map((r) => {
      const terminal = runTerminalOf(r.identifier);
      return { ...r, terminal, cli: terminal ? null : cliOf(r) };
    });
  return out.sort((a, b) => rank(a) - rank(b) || (b.changed ?? 0) - (a.changed ?? 0));
}

// An agent that ended its turn while its run is still open waits for the developer: it asked in plain
// text, not with a question tool (no "blocked" status then).
/** @param {import("../types.js").Row} r */
export const turnWaits = (r) => {
  const st = r.terminal?.status ?? r.cli?.status;
  return Boolean(r.run) && (st === "idle" || st === "done");
};

// needs you (question, then plan, then review; a blocked agent counts as a question), running, the rest.
/** @param {import("../types.js").Row} r */
export function rank(r) {
  if (r.terminal?.status === "blocked" || r.cli?.status === "blocked" || r.attention === "question")
    return 0;
  if (r.attention === "plan_ready") return 1;
  if (r.attention === "review") return 2;
  if (turnWaits(r)) return 3;
  if (r.run || r.terminal || r.cli) return 4;
  return 5;
}

/** The light of a row: "blocked" (needs you now), "waiting" (plan or review), "working", "idle".
 *  @param {import("../types.js").Row} r */
export function light(r) {
  if (r.terminal?.status === "blocked" || r.cli?.status === "blocked" || r.attention === "question")
    return "blocked";
  if (r.attention) return "waiting";
  // The agent's own status (app terminal, else herdr CLI) knows best; without one, the server's run.
  const st = r.terminal?.status ?? r.cli?.status;
  if (st) return st === "working" ? "working" : "idle";
  return r.run?.state === "running" ? "running" : "idle";
}

/** @param {number | null} ms */
const ago = (ms) => {
  if (!ms) return "";
  const m = Math.floor((Date.now() - ms) / 60000);
  return m < 1
    ? "now"
    : m < 60
      ? `${m}m`
      : m < 1440
        ? `${Math.floor(m / 60)}h`
        : `${Math.floor(m / 1440)}d`;
};
/** @type {Record<string, string>} */
const STATUS_WORD = { working: "working", blocked: "waits for you", idle: "idle", done: "done" };
/** One line on the run: the ticket's state, where the agent runs and what it does, how long the run is on.
 *  @param {import("../types.js").Row} r */
export function runLine(r) {
  const parts = [r.state];
  if (r.terminal)
    parts.push(
      STATUS_WORD[/** @type {string} */ (r.terminal.status)] ?? r.terminal.status ?? "live",
    );
  else if (r.cli) parts.push(`herdr CLI · ${STATUS_WORD[r.cli.status] ?? r.cli.status}`);
  else if (r.run) parts.push(r.run.state === "running" ? "running, no terminal here" : r.run.state);
  if (r.run?.started) parts.push(ago(r.run.started));
  return parts.filter(Boolean).join(" · ");
}

/** @type {Record<string, string>} */
export const ATTENTION_TEXT = {
  question: "Asked a question",
  plan_ready: "Plan ready",
  review: "Ready for review",
};

/** What the row waits for, in words, or null. @param {import("../types.js").Row} r */
export function why(r) {
  if (r.terminal?.status === "blocked") return "Agent waits for you";
  if (r.cli?.status === "blocked") return "Agent waits for you (herdr CLI)";
  return r.attention ? ATTENTION_TEXT[r.attention] : null;
}

/** The projects of the loaded rows with counts, by name. @param {string} [which] */
export function projects(which = "mine") {
  const by = new Map();
  for (const r of data(which)?.rows ?? []) {
    const p = by.get(r.project.id) ?? { id: r.project.id, name: r.project.name, count: 0 };
    p.count++;
    by.set(r.project.id, p);
  }
  return [...by.values()].sort((a, b) => a.name.localeCompare(b.name));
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
const KEY_OPEN_REQUEST = "bakers.open.request";

function focusPending() {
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
 * @param {import("../types.js").Row} r a row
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
 *  @param {import("../types.js").Row} r */
export const openTicket = (r) => openDetail(r, "ticket");

/**
 * The ticket detail page on one tab: "ticket" (the ticket itself), "run" (its run's chat: the live
 * terminal, else the run's log), "ask" (the Asks of the ticket's project).
 * @param {import("../types.js").Row} r @param {string} [tab]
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
  findLog(r.branch)
    .then((path) => {
      if (!path) {
        setShared(KEY_DETAIL, {
          .../** @type {Record<string, unknown>} */ (shared(KEY_DETAIL)),
          tab: "ticket",
          note: "No run of this ticket left a log on this computer.",
        });
        showScreen("ticket");
        return;
      }
      const w = why(r);
      const live = Boolean(r.cli); // a herdr CLI run: alive, but not a terminal of this app
      setShared("bakers.chat.log", {
        identifier: r.identifier,
        path,
        waits: Boolean(w),
        live,
        title: `${r.identifier} · ${r.title}${r.run ? ` · run #${r.run.number ?? ""}` : ""} · ${live ? `herdr CLI ${/** @type {import("../types.js").CliAgent} */ (r.cli).pane}, read from its log` : "ended, its log"}`,
        note: live
          ? `${r.identifier} runs in the herdr CLI (${/** @type {import("../types.js").CliAgent} */ (r.cli).pane})${w ? `: ${w}` : ""}. Answer it under Ask.`
          : w
            ? `${r.identifier}: ${w}. The run has ended; its agent cannot take a reply.`
            : "This run has ended. Its agent cannot take a reply.",
      });
      showScreen("chat");
    })
    .catch(() => showScreen("ticket"));
}

/** bakers writes for the ticket cards. */
export const actions = {
  /** @param {string} ticket */
  approvePlan: (ticket) =>
    run(
      [
        "tools",
        "tool_api__bakers_ticket_transition",
        "--data",
        JSON.stringify({ ticket, state: "working" }),
      ],
      "approve plan",
    ),
  /** @param {string} ticket @param {string} body */
  answer: async (ticket, body) => {
    await run(
      [
        "tools",
        "tool_api__bakers_comment_create",
        "--data",
        JSON.stringify({ ticket, type: "comment", body }),
      ],
      "answer",
    );
    await run(
      [
        "tools",
        "tool_api__bakers_ticket_update",
        "--data",
        JSON.stringify({ ticket, labels_remove: ["Question"], frozen: false }),
      ],
      "unfreeze",
    );
  },
  /** @param {string} ticket @param {string} [type] */
  comments: (ticket, type) =>
    run(
      [
        "tools",
        "tool_api__bakers_comment_read",
        "--data",
        JSON.stringify({ ticket, newest: 5, ...(type ? { type: [type] } : {}) }),
      ],
      "comments",
    ),
};
