// Today's Bakery as data: one world (tickets, terminals, spaces, the helper, bakers) and the scenes drawn
// from it, each named by its legacy view (`<mod>:<view>`, BAKERY_ROUTES' key) with its props. renderRoute draws
// a scene with the bakers route that replaces that view (plan map M1).
import { setSystemTime } from "bun:test";
import { readFileSync } from "node:fs";
import { BAKERY_ROUTES } from "../../scripts/layout.js";
import {
  type El,
  cx,
  env,
  fireTimers,
  flush,
  load,
  mount,
  reset as harnessReset,
} from "../harness";
import {
  agent,
  reset,
  res,
  seedChatLog,
  seedFeed,
  space,
  unworld,
  world,
} from "../fixtures/bakery";

const router = await import("../../mods/bakers/core/router.js");
// The module state a scene starts without (base() resets it).
const coreHelper = await import("../../mods/bakers/core/helper.js");
const chatGlance = await import("../../mods/bakers/chat/glance.js");
const resourcesState = await import("../../mods/bakers/resources/state.js");
const ticketFeed = await import("../../mods/bakers/ticket/bakery.js");
const shellState = await import("../../mods/bakers/shell/state.js");

export const T0 = Date.UTC(2026, 11, 1, 10);
const MIN = 60_000;

// --- tickets ---

const row = (
  identifier: string,
  title: string,
  state: string,
  project: { id: string; name: string },
  extra: Record<string, unknown> = {},
) => ({
  identifier,
  uuid: `u-${identifier.toLowerCase()}`,
  title,
  state,
  type: null,
  project,
  labels: [],
  frozen: false,
  changed: T0 - 5 * MIN,
  assignee: null,
  branch: null,
  attention: null,
  run: null,
  terminal: null,
  ...extra,
});
const APP = { id: "p-app", name: "herdr-app" };
const SHOP = { id: "p-shop", name: "shop" };
const ROWS = [
  row("HERDRAPP-41", "Answer the CI question", "working", APP, {
    attention: "question",
    labels: ["Question"],
    frozen: true,
    branch: "herdrapp-41",
    changed: T0 - 2 * MIN,
    run: { number: 7, state: "running", started: T0 - 60 * MIN, agent: "claude" },
  }),
  row("HERDRAPP-42", "Plan the release", "plan", APP, {
    attention: "plan_ready",
    branch: "herdrapp-42",
    changed: T0 - 3 * MIN,
  }),
  row("HERDRAPP-43", "Port the chat", "working", APP, {
    branch: "herdrapp-43",
    changed: T0 - 4 * MIN,
    run: { number: 9, state: "running", started: T0 - 10 * MIN, agent: null },
  }),
  row("HERDRAPP-44", "Tidy the README", "qualification", APP, { changed: T0 - 5 * MIN }),
  row("SHOP-12", "Review checkout", "review", SHOP, {
    attention: "review",
    branch: "shop-12",
    changed: T0 - 6 * MIN,
  }),
];
const feed = (scope: string, rows: any[]) => ({
  at: T0 - MIN,
  me: { uuid: "u-me" },
  scope,
  rows,
  error: null,
});
export const FEED_MINE = feed("mine", ROWS);
export const FEED_ALL = feed("all", [
  ...ROWS,
  row("SHOP-13", "Someone else's ticket", "working", SHOP, { changed: T0 - 7 * MIN }),
]);
export const ERR = "bakers offline: the bakers CLI was not found";

// --- herdr: spaces, tabs, agents, terminals ---

const tab = (id: string, index: number, extra: Record<string, unknown> = {}) => ({
  id,
  index,
  name: String(index),
  named: false,
  active: false,
  status: null,
  panes: 1,
  zoomed: false,
  settled: false,
  settled_at: null,
  changed_at: null,
  working_since: null,
  ...extra,
});
const SHELL = {
  key: "shell",
  name: "zsh",
  icon: "icons/shell.svg",
  tint: true,
  tile: null,
  color: null,
  shell: true,
  agent: false,
};
const pane = (
  id: string,
  tabId: string,
  terminal: string,
  extra: Record<string, unknown> = {},
) => ({
  pane: id,
  terminal,
  tab: tabId,
  title: "",
  cwd: "/w/app",
  branch: "main",
  status: null,
  app: null,
  program: SHELL,
  focused: false,
  zoomed: false,
  movable: false,
  ...extra,
});

/** The world's spaces; `active` names sp1's shown tab. */
export function spaces(active = "tb1") {
  return [
    space("sp1", {
      name: "app",
      named: true,
      tabs: [
        tab("tb1", 1, { status: "blocked" }),
        tab("tb2", 2, { status: "working", working_since: T0 - 10 * MIN }),
        tab("tb3", 3),
      ].map((t) => ({ ...t, active: t.id === active })),
    }),
    space("sp2", {
      index: 2,
      name: "shop",
      named: true,
      folder: "/w/shop",
      active: false,
      tabs: [tab("tb4", 1, { active: true })],
    }),
  ];
}

// --- the helper (flockbook-modfeed) ---

const jl = (...lines: unknown[]) => ({
  code: 0,
  stdout: `${lines.map((l) => JSON.stringify(l)).join("\n")}\n`,
  stderr: "",
});
const header = (command: string) => ({ type: "header", protocol: 1, sidecar: "0.15.1", command });
const END = { type: "end", ok: true, ms: 1 };
export const LOG_PATH = "/home/test/.claude/projects/-w-app/ab12.jsonl";
export const REPLY = [
  "All 12 pass.",
  "",
  "```",
  "bun run test",
  "```",
  "",
  "| Suite | Tests |",
  "|---|---|",
  "| harness | 12 |",
].join("\n");
const COMMANDS = [
  "version",
  "feed",
  "status",
  "card",
  "approve",
  "answer",
  "send",
  "commands",
  "glance",
  "summary",
  "resources",
  "open-check",
  "update-check",
  "phone",
  "helper",
];
const CONTEXT = `**Model:** claude-opus-5-5
**Tokens:** 56.2k / 200k (28%)

### Estimated usage by category

| Category | Tokens | Percentage |
|---|---|---|
| System prompt | 4.1k | 2.0% |
| Messages | 50k | 25% |
| Free space | 120k | 60% |
`;
const resource = (id: string, kind: string, target: string, title: string) => ({
  type: "res",
  id,
  kind,
  target,
  title,
  detail: kind === "pr" ? "github.com" : "/w/app",
  row: "a1",
  first_ts: T0 - 20 * MIN,
  last_ts: T0 - 20 * MIN,
  mentions: 1,
});

// The helper's phone line: Tailscale signed in, the phone page off, Serve not set.
const PHONE = {
  type: "phone",
  tailscale: { login: "me@example.com", dns: "box.tail1.ts.net" },
  tailscale_error: null,
  user: "me@example.com",
  port: 8787,
  read_only: false,
  serve: { set: false, url: null, command: "tailscale serve --bg 8787", reason: null },
  qr: null,
  service: {
    kind: "systemd",
    state: "off",
    file: "/home/test/.config/systemd/user/flockbook-serve.service",
    message: null,
  },
};

/** What the helper answers: `args[0]` is its command. */
function helper(args: string[]) {
  const c = args[0];
  const terminal = args[args.indexOf("--terminal") + 1];
  if (c === "version") return jl(header(c), { type: "version", commands: COMMANDS }, END);
  if (c === "feed" && terminal === "t7")
    return jl(
      header(c),
      { type: "log", agent: "claude", path: LOG_PATH, start: 0, size: 10, cursor: "c1" },
      { type: "splice", at: 0, count: 2 },
      { type: "row", id: "u1", k: "user", text: "Run the tests", ts: T0 - 3 * MIN },
      { type: "row", id: "a1", k: "assistant", text: REPLY, ts: T0 - 2 * MIN },
      END,
    );
  if (c === "card" && terminal === "t7")
    return jl(
      header(c),
      {
        type: "card",
        kind: "approval",
        request: "toolu_1",
        title: "Bash command",
        command: "bun test",
        tool: "Bash",
      },
      END,
    );
  if (c === "approve" || c === "answer" || c === "send")
    return jl(header(c), { type: "done", result: "sent", message: null }, END);
  if (c === "phone") return jl(header(c), PHONE, END);
  if (c === "resources")
    return jl(
      header(c),
      resource("r1", "pr", "https://github.com/pascal/herdr-app/pull/32", "PR #32"),
      resource("r2", "doc", "/w/app/README.md", "README.md"),
      { ...END, cursor: "rc1", full: true },
    );
  return jl(header(c), END);
}

// A Claude Code permission dialog, as `hc read` gives t7's screen.
export const SCREEN = [
  "⏺ Bash(bun test)",
  "",
  "────────────────────────────────────────",
  " Bash command",
  "",
  "   bun test",
  "   Run the tests",
  "",
  " Do you want to run bun test?",
  " ❯ 1. Yes",
  "   2. No",
  "",
].join("\n");

// --- bakers: JSON:API reads, CLI writes ---

const comment = (id: string, type: string, body: string, created: string, n: number) =>
  res("bb_comment--bb_comment", id, {
    bb_comment_type: type,
    body,
    created,
    author_name: "claude",
    drupal_internal__id: n,
  });
export const SUMMARY = [
  "### 🎯 Outcome",
  "",
  "CI runs the tests on every push.",
  "",
  "### ➡️ Next action",
  "",
  "Answer which runner CI uses.",
].join("\n");
export const QUALIFICATION = [
  "### Acceptance",
  "",
  "- **AC-1**: CI runs `bun run test` on every push.",
  "- **AC-2**: A failing test blocks the merge.",
].join("\n");
export const QUESTION = [
  "# Question",
  "",
  "1. **Runner.** Which runner should CI use?",
  "   - a) GitHub-hosted (**recommended**: no machine to keep)",
  "   - b) Self-hosted",
].join("\n");
const COMMENTS: Record<string, any[]> = {
  "HERDRAPP-41": [
    comment("c-sum", "summary", SUMMARY, "2026-12-01T09:00:00+00:00", 1),
    comment("c-qual", "qualification", QUALIFICATION, "2026-12-01T09:10:00+00:00", 2),
    comment("c-q", "comment", QUESTION, "2026-12-01T09:20:00+00:00", 3),
  ],
};
const doc = (data: unknown[]) => ({ data, links: {} });

/** The JSON:API document for a request (the decoded URL). */
function route(url: string) {
  if (/\/jsonapi$/.test(url)) return { meta: { links: { me: { meta: { id: "u-me" } } } } };
  const id = /\[value\]=([A-Z]+-\d+)/.exec(url)?.[1] ?? "";
  if (url.includes("/bb_comment/")) {
    const types = [...url.matchAll(/\[value\]\[\]=([a-z_]+)/g)].map((m) => m[1]);
    const nullType = url.includes("IS NULL");
    return doc(
      (COMMENTS[id] ?? []).filter((c) =>
        nullType ? false : types.includes(c.attributes.bb_comment_type),
      ),
    );
  }
  if (url.includes("/bb_ticket/")) {
    const r = FEED_ALL.rows.find((x) => x.identifier === id);
    return doc(
      r
        ? [
            res("bb_ticket--bb_ticket", r.uuid, {
              identifier: r.identifier,
              title: r.title,
              state: r.state,
              url: `https://bakers.test/ticket/${r.identifier}`,
              description: "CI should run the tests.\n\nI want to know which runner to use.",
              branch_name: r.branch,
              assignee_name: null,
            }),
          ]
        : [],
    );
  }
  return doc([]);
}

/** What a bakers tool answers (`bakers tools <tool> --data <json>`): done; a new ticket is HERDRAPP-45. */
const done = (name: string) => ({
  code: 0,
  stdout: JSON.stringify([
    "Done",
    JSON.stringify(/ticket_create$/.test(name) ? { identifier: "HERDRAPP-45" } : {}),
  ]),
  stderr: "",
});
let tool: (name: string, args: Record<string, unknown>) => any = done;
/** A flow's own bakers CLI: `fn` answers each tool call, or undefined for the usual answer. */
export function answerTools(fn: (name: string, args: Record<string, unknown>) => any) {
  tool = (name, args) => fn(name, args) ?? done(name);
}
/** The runs' logs on this computer (findLog), by the branch's folder name. */
export const runLogs: Record<string, string> = {};

function exec(cmd: string, args: string[]) {
  if (cmd.endsWith("/flockbook/bin/flockbook-modfeed")) return helper(args);
  if (cmd === "bakers" && args[0] === "tools") return tool(args[1], JSON.parse(args[3]));
  if (cmd === "sh" && args[1].startsWith("ls -t"))
    return { code: 0, stdout: runLogs[args[4]] ?? "", stderr: "" };
  if (cmd === "sh")
    return args[1].includes("claude -p")
      ? { code: 0, stdout: JSON.stringify({ result: CONTEXT }), stderr: "" }
      : { code: 0, stdout: '"cwd":"/w/app"\n', stderr: "" };
  return { code: 127, stdout: "", stderr: "no exec in tests" };
}

/** `hc`: t7 waits at its dialog; t9 works. Both at a pane's size. */
function hc(args: string[]) {
  const [c, address] = args;
  if (c === "read")
    return {
      code: 0,
      stdout: JSON.stringify({ text: address === "t7" ? SCREEN : "" }),
      stderr: "",
    };
  if (c === "get")
    return {
      code: 0,
      stdout: JSON.stringify({
        state: "live",
        status: address === "t7" ? "blocked" : "working",
        turn: 0,
        // A pane's size, as Herdr gives a shown terminal (the chat card's answer needs at least 80x30).
        cols: 123,
        rows: 32,
      }),
      stderr: "",
    };
  return { code: 0, stdout: "{}", stderr: "" };
}

/** The world every scene starts from, `which` feed in memory (none for "none"). */
export function base(which: "mine" | "all" | "none" = "mine") {
  reset();
  setSystemTime(new Date(T0));
  coreHelper.forgetCommands();
  chatGlance.forgetGlance();
  resourcesState.forgetResources();
  resourcesState.forgetCache();
  ticketFeed._resetMeForTests();
  tool = done;
  for (const k of Object.keys(runLogs)) delete runLogs[k];
  world(route, exec);
  env.hc = hc as any;
  env.layout = JSON.parse(
    readFileSync(new URL("../../layouts/bakery.json", import.meta.url), "utf8"),
  );
  env.spaces = spaces();
  env.agents = [
    agent("t7", "blocked", { pane: "p7", tab: "tb1", tab_index: 1, tab_name: "1", focused: true }),
    agent("t9", "working", { pane: "p9", tab: "tb2", tab_index: 2, tab_name: "2" }),
  ];
  const claude = env.agents[0].program;
  env.panes = [
    pane("p7", "tb1", "t7", {
      status: "blocked",
      app: "claude-code",
      program: claude,
      focused: true,
    }),
    pane("p9", "tb2", "t9", { status: "working", app: "claude-code", program: claude }),
    pane("p3", "tb3", "t3"),
  ];
  env.terminals = [
    {
      address: "t7",
      state: "live",
      status: "blocked",
      turn: 0,
      labels: { "bakers.ticket": "HERDRAPP-41", "bakers.run": "7" },
      selection: null,
    },
    {
      address: "t9",
      state: "live",
      status: "working",
      turn: 0,
      labels: { "bakers.ticket": "HERDRAPP-43", "bakers.run": "9" },
      selection: null,
    },
    { address: "t3", state: "live", status: null, turn: 0, labels: {}, selection: null },
  ];
  env.focused = {
    space: "sp1",
    tab: "tb1",
    pane: "p7",
    terminal: "t7",
    shown: null,
    agent: "t7",
    cwd: "/w/app",
    selection: null,
  };
  // A load ran just now, so no scene starts another one (its result would replace the fixture).
  Object.assign(ticketFeed._loadingForTests(), { mine: T0, all: T0 });
  env.shared["bakers.cli.at"] = T0;
  if (which !== "none") seedFeed("mine", FEED_MINE);
  if (which === "all") seedFeed("all", FEED_ALL);
}

/** A bakers whose open-tickets lists answer FEED_MINE's rows; every other read as route(). */
function listsMine(url: string) {
  if (!url.includes("/bb_ticket/") || /\[value\]=[A-Z]+-\d+/.test(url)) return route(url);
  return doc(
    FEED_MINE.rows.map((r) =>
      res("bb_ticket--bb_ticket", r.uuid, {
        identifier: r.identifier,
        title: r.title,
        state: r.state,
      }),
    ),
  );
}

/**
 * A Herdr start (decision 1): the last session's rows are still in shared, memory is empty, and the owner's first
 * start runs. Its first refresh has not answered ("waits"), fails with ERR as `bakers auth token` exiting 127 does
 * ("fails"), or loads FEED_MINE's tickets ("loads").
 */
export function cold(first: "waits" | "fails" | "loads") {
  base("none");
  Object.assign(ticketFeed._loadingForTests(), { mine: null, all: null });
  env.shared["bakers.tickets"] = FEED_MINE;
  if (first === "loads") world(listsMine, exec);
  else {
    const answer = env.exec;
    env.exec = ((cmd: string, args: string[], opts: unknown) =>
      cmd === "bakers" && args[0] === "auth"
        ? first === "fails"
          ? { code: 127, stdout: "", stderr: "" }
          : new Promise(() => {})
        : answer(cmd, args, opts)) as any;
  }
  shellState.startBakery(cx(), {}, false);
  env.timers = []; // the owner's later rounds are not the scene's
}

/** Puts back the clock, the harness's fetch and its defaults (a file that never resets sees no Bakery theme). */
export function cleanup() {
  setSystemTime();
  unworld();
  harnessReset();
}

/** The ticket page open on `tab`, as openDetail leaves it. */
export function detail(tab: string, extra: Record<string, unknown> = {}) {
  const d = { identifier: "HERDRAPP-41", project: "p-app", tab, at: T0, ...extra };
  env.shared["bakers.detail"] = d;
  env.shared["bakers.ticket.open"] = d.identifier;
}

export type Scene = {
  name: string;
  /** The M1 legacy key, `<mod>:<view>`. */
  key: string;
  props?: Record<string, unknown>;
  setup(): void;
  /** Routes the new side needs besides the scene's own. */
  needs?: string[];
  /** Element ids clicked once drawn (a settings page is a click away). */
  clicks?: string[];
};

const MENU_TB1 = [
  { label: "Rename…", cmd: "tab.rename", args: { id: "tb1" } },
  { label: "Move right", cmd: "tab.move", args: { id: "tb1", index: 2 } },
  { label: "Open terminal", act: "terminal", args: { address: "t7" }, sep: true },
  { label: "Show panes", act: "panes" },
  { label: "Split right", cmd: "pane.split", args: { direction: "right" } },
  { label: "Split down", cmd: "pane.split", args: { direction: "down" } },
  { label: "Put away", cmd: "tab.settle", args: { id: "tb1" }, sep: true },
  { label: "Close tab", act: "shell.close-tab", args: { id: "tb1" }, danger: true },
];

const s = (
  name: string,
  key: string,
  setup: () => void = () => base(),
  extra: Partial<Scene> = {},
): Scene => ({ name, key, setup, ...extra });

// The contribution routes a scene draws (plan M1): the top bar's tools, the sidebar's items and Projects, the
// settings' summary part and Phone section. The Tickets screen and the other views draw none.
const TOP = ["chat.terminal-button", "ticket.switcher-button"];
const SIDE = ["ask.side-item", "ticket.side-item", "project.groups"];

export const SCENES: Scene[] = [
  s("top", "bakery:top", () => base(), { needs: TOP }),
  s(
    "top-sidebar",
    "bakery:top",
    () => {
      base();
      env.shared["bakery.sidebar"] = true;
    },
    { needs: TOP },
  ),
  s(
    "side",
    "bakery:side",
    () => {
      base();
      env.shared["bakers.side.open"] = ["p-app", "p-shop"];
    },
    { needs: SIDE },
  ),
  s(
    "side-peek",
    "bakery:side",
    () => {
      base();
      env.shared["bakers.side.open"] = ["p-app"];
    },
    { props: { peek: true, overlay: "o1" }, needs: SIDE },
  ),
  s("tickets", "bakery:overview"),
  s("tickets-all", "bakery:overview", () => {
    base("all");
    env.shared["bakers.scope"] = "all";
  }),
  s("tickets-project", "bakery:overview", () => {
    base();
    env.shared["bakery.tickets.project"] = "p-app";
  }),
  s("head-ticket", "bakery:tickethead", () => {
    base();
    detail("ticket");
  }),
  s("head-run", "bakery:tickethead", () => {
    base();
    detail("run");
  }),
  s("head-ask", "bakery:tickethead", () => {
    base();
    detail("ask");
  }),
  s("ticket-page", "bakery:ticket", () => {
    base();
    detail("ticket");
  }),
  s("ticket-page-note", "bakery:ticket", () => {
    base();
    detail("ticket", { note: "No run of this ticket left a log on this computer." });
  }),
  s("chat", "bakery:chat"),
  s("chat-log", "bakery:chat", () => {
    base();
    env.agents = [];
    env.readText = () =>
      [
        { type: "user", message: { content: "Run the tests" } },
        { type: "assistant", message: { content: [{ type: "text", text: REPLY }] } },
      ]
        .map((e) => JSON.stringify(e))
        .join("\n");
    seedChatLog({
      identifier: "HERDRAPP-43",
      path: LOG_PATH,
      waits: false,
      live: false,
      title: "HERDRAPP-43 · Port the chat · run #9 · ended, its log",
      note: "This run has ended. Its agent cannot take a reply.",
    });
  }),
  s("chat-no-helper", "bakery:chat", () => {
    base();
    const answer = env.exec;
    env.exec = ((cmd: string, args: string[], opts: unknown) =>
      cmd.endsWith("/flockbook/bin/flockbook-modfeed")
        ? { code: 127, stdout: "", stderr: "" }
        : answer(cmd, args, opts)) as any;
  }),
  s("termbar", "bakery:termbar", () => base(), {
    props: { terminal: "t7", name: "Claude Code", overlay: "o1" },
  }),
  s("context", "bakery:context", () => base(), { props: { path: LOG_PATH, overlay: "o1" } }),
  s("asks", "bakers-ask:", () => base(), { props: { page: true } }),
  s(
    "asks-ticket",
    "bakers-ask:",
    () => {
      base();
      detail("ask");
    },
    { props: { page: true } },
  ),
  s("palette-root", "bakery:palette", () => base(), {
    props: { ticket: "HERDRAPP-41", page: null, overlay: "o1" },
  }),
  s("palette-needs", "bakery:palette", () => base(), {
    props: { ticket: "HERDRAPP-41", page: "needs", overlay: "o1" },
  }),
  s("palette-tickets", "bakery:palette", () => base(), {
    props: { ticket: "HERDRAPP-41", page: "tickets", overlay: "o1" },
  }),
  s("palette-ticket", "bakery:palette", () => base(), {
    props: { ticket: "HERDRAPP-41", page: "ticket", overlay: "o1" },
  }),
  s("palette-new", "bakery:palette", () => base(), {
    props: { ticket: "HERDRAPP-41", page: "new", overlay: "o1" },
  }),
  s("switcher", "bakers-switcher:", () => base(), { props: { overlay: "o1" } }),
  s("settings-bakers", "bakery:settings", () => base(), { props: { overlay: "o1" } }),
  s("settings-voice", "bakery:settings", () => base(), {
    props: { overlay: "o1" },
    clicks: ["set-nav-voice"],
  }),
  s("settings-general", "bakery:settings", () => base(), {
    props: { overlay: "o1" },
    clicks: ["set-nav-general"],
    needs: ["chat.summary-settings"],
  }),
  s("settings-phone", "bakery:settings", () => base(), {
    props: { overlay: "o1" },
    clicks: ["set-nav-phone"],
    needs: ["phone.section"],
  }),
  s("settings-updates", "bakery:settings", () => base(), {
    props: { overlay: "o1" },
    clicks: ["set-nav-updates"],
  }),
  // Task 26: Asks and the chat view, a switch each (the test world has both on).
  s("settings-experimental", "bakery:settings", () => base(), {
    props: { overlay: "o1" },
    clicks: ["set-nav-experimental"],
  }),
  s(
    "settings-experimental-off",
    "bakery:settings",
    () => {
      base();
      // As shipped: both off, as config.json says (text null: the dialog's read of no file keeps it).
      env.shared["bakery.config"] = {
        file: { experimental_asks: false, experimental_chat: false },
        bad: false,
        text: null,
      };
    },
    { props: { overlay: "o1" }, clicks: ["set-nav-experimental"] },
  ),
  s("resources", "bakery:resources", () => base(), { props: { overlay: "o1" } }),
  s("menu-tab", "bakery:menu", () => base(), { props: { items: MENU_TB1, overlay: "o1" } }),
  // The no-rows states: before the first load, and when it failed.
  s("tickets-loading", "bakery:overview", () => cold("waits")),
  s("side-loading", "bakery:side", () => cold("waits"), { needs: SIDE }),
  s("switcher-loading", "bakers-switcher:", () => cold("waits"), { props: { overlay: "o1" } }),
  s("asks-loading", "bakers-ask:", () => cold("waits"), { props: { page: true } }),
  s("tickets-error", "bakery:overview", () => cold("fails")),
  s("side-error", "bakery:side", () => cold("fails"), { needs: SIDE }),
  s("switcher-error", "bakers-switcher:", () => cold("fails"), { props: { overlay: "o1" } }),
  s("asks-error", "bakers-ask:", () => cold("fails"), { props: { page: true } }),
];

export const scene = (name: string): Scene => {
  const found = SCENES.find((x) => x.name === name);
  if (!found) throw new Error(`no scene ${name}`);
  return found;
};

/** Clicks `id` in the tree `draw()` gives. */
function clickIn(draw: () => any, id: string) {
  const el = findId(draw(), id);
  if (!el?._h?.on_click) throw new Error(`no click on ${id}`);
  el._h.on_click({ click_count: 1, modifiers: {} }, cx());
}

/** The first element (depth first, rows of a virtual list included) whose id is `id`. */
export function findId(el: any, id: string): any {
  if (!el || typeof el !== "object" || !("nodes" in el)) return null;
  if (el.calls?.id?.[0] === id) return el;
  const kids =
    el.kind === "v_virtual_list" && typeof el.arg?.render === "function"
      ? el.arg.render({ start: 0, end: el.arg.n })
      : el.nodes;
  for (const k of kids) {
    const f = findId(k, id);
    if (f) return f;
  }
  return null;
}

/** Mounts a view (its timers' first round run, as Herdr runs them soon after) and draws it. */
async function draw(View: any, props: Record<string, unknown>, sc: Scene) {
  const view = mount(View, props);
  await flush();
  fireTimers();
  await flush();
  for (const id of sc.clicks ?? []) {
    clickIn(() => view.render(cx()), id);
    await flush();
  }
  return { view, tree: view.render(cx()) as El };
}

/** The scene drawn by the bakers route that replaces it. */
export async function renderRoute(sc: Scene): Promise<El> {
  return (await mountRoute(sc)).tree;
}
export async function mountRoute(sc: Scene, then?: () => void) {
  sc.setup();
  then?.();
  return draw(await load("bakers/main.js"), { view: BAKERY_ROUTES[sc.key], ...sc.props }, sc);
}

/** The new side can draw the scene: its route and every route it needs are registered. */
export function modernReady(sc: Scene): boolean {
  return [BAKERY_ROUTES[sc.key], ...(sc.needs ?? [])].every((r) => router.viewOf(r) !== null);
}
