// The legacy Bakery tests' vocabulary (tests-bakery/stub/*.mjs, fake-cx.mjs, fixtures.mjs,
// bakers-world.mjs) over the common harness, so a copied test changes only its imports.
import { afterAll, beforeEach } from "bun:test";
import { env, reset as harnessReset } from "../harness";

// Loaded once the harness has mocked "herdr".
const coreApi = await import("../../mods/bakers/core/api.js");
// The ticket content's memory: a seed may be any shape, as the shared keys took before Task 22.
const ticketFeed: any = await import("../../mods/bakers/ticket/bakery.js");
const ticketState: any = await import("../../mods/bakers/ticket/state.js");
const chatState: any = await import("../../mods/bakers/chat/state.js");

export { lastList, made, scrolls as calls } from "../harness";
export const fake: any = env;
export const log = env.log;

// The fields the harness knows; reset() deletes any other a test added to fake.
const known = new Set(Object.keys(env));
// The harness's own fetch stub, which unworld() puts back.
const harnessFetch = globalThis.fetch;

const none = () => ({ code: 127, stdout: "", stderr: "no exec in tests" });

/** The harness reset, then the legacy stub's defaults. */
export function reset() {
  harnessReset();
  for (const k of Object.keys(env)) if (!known.has(k)) delete fake[k];
  Object.assign(env, {
    home: "/home/test",
    appHome: "/home/test/.config/herdr-app",
    themePrefix: "#",
    overlayId: "o1",
    exec: async () => none(),
    // As the legacy stub's hc went through its exec: no exec at all answers 127 too.
    hc: (args: string[]) => (env.exec ? env.exec("hc", args) : none()),
  });
}

/**
 * Call at the top of a test file that uses the Bakery reset: it runs before each test, and the file's
 * end puts back the harness defaults, so its legacy ones (themePrefix "#" ...) never reach the next file.
 */
export function useBakery() {
  beforeEach(reset);
  afterAll(() => {
    for (const k of Object.keys(env)) if (!known.has(k)) delete fake[k];
    harnessReset();
  });
}

/** The first element (depth first) whose id is `id`. */
export function byId(el: any, id: string): any {
  if (!el || typeof el !== "object") return null;
  if (el._a && el._a.id === id) return el;
  for (const k of el.kids || []) {
    const f = byId(k, id);
    if (f) return f;
  }
  return null;
}

/** All text in an element tree, for assertions. */
export function textOf(el: any): string {
  if (el == null) return "";
  if (typeof el === "string" || typeof el === "number") return String(el);
  const own = el._a && typeof el._a.text === "string" ? el._a.text : "";
  return [own, ...(el.kids || []).map(textOf)].filter(Boolean).join(" ");
}

/** A fake cx: collects spawned tasks so a test can await them, counts notify calls. */
export function fakeCx(): any {
  const cx: any = {
    tasks: [],
    notified: 0,
    timers: [],
    notify() {
      cx.notified++;
    },
    spawn(f: (cx: any) => any) {
      const p = f(cx);
      cx.tasks.push(p);
      return p;
    },
    timer: {
      every(ms: number, f: unknown) {
        cx.timers.push({ ms, f });
        return 0;
      },
      after(ms: number, f: unknown) {
        cx.timers.push({ ms, f, once: true });
        return 0;
      },
    },
    // A task still pending after a few ms (a loop on nextCommand) is let go.
    async settle() {
      while (cx.tasks.length) {
        const p = cx.tasks.shift();
        await Promise.race([p, new Promise((r) => setTimeout(r, 5))]);
      }
    },
  };
  return cx;
}

const program = (key: string, name: string) => ({
  key,
  name,
  icon: `icons/${key}.svg`,
  tint: true,
  tile: null,
  color: null,
  shell: false,
  agent: true,
});

/** An agent as agents() describes it, in space sp1. */
export function agent(address: string, status: string, extra: Record<string, unknown> = {}) {
  return {
    address,
    pane: `p-${address}`,
    space: "sp1",
    space_name: "app",
    tab: `tb-${address}`,
    tab_index: 1,
    tab_name: "1",
    status,
    app: "claude-code",
    program: program("claude", "Claude Code"),
    title: "",
    seq: 1,
    pinned: false,
    focused: false,
    ...extra,
  };
}

/** A space as spaces() describes it. */
export function space(id = "sp1", extra: Record<string, unknown> = {}) {
  return {
    id,
    index: 1,
    name: "app",
    named: false,
    folder: "/w/app",
    machine: null,
    branch: "main",
    active: true,
    status: null,
    tabs: [],
    ...extra,
  };
}

const ok = (stdout = "") => ({ code: 0, stdout, stderr: "" });
export const decoded = (u: unknown) => decodeURIComponent(String(u).replace(/\+/g, " "));
/** A JSON:API resource. */
export const res = (type: string, id: string, attributes = {}, relationships = {}) => ({
  id,
  type,
  attributes,
  relationships,
});
/** What a route returns for a refused request: the status and the error's detail, as the server sends them. */
export const refused = (status: number, detail: string) => ({
  refused: { status, body: { errors: [{ detail }] } },
});

/**
 * A bakers for the reads: `bakers auth token` hands out a token, and fetch answers a JSON:API
 * document from `route(decoded url)`. A file that calls it calls unworld() after each test.
 * @param route the document for a request (the decoded URL), or `refused(...)`
 * @param other the rest of the CLI (the writes)
 */
export function world(
  route: (url: string) => any,
  other: (cmd: string, args: string[], opts?: unknown) => any = () => ({
    code: 1,
    stdout: "",
    stderr: "unexpected",
  }),
) {
  // core/api.js keeps a module-level session.
  coreApi._resetForTests();
  const seen: { url: string; headers: any }[] = [];
  env.exec = ((cmd: string, args: string[], opts?: unknown) =>
    cmd === "bakers" && args[0] === "auth"
      ? ok(JSON.stringify({ base_url: "https://b.test", token: "tk" }))
      : other(cmd, args, opts)) as any;
  globalThis.fetch = (async (url: any, init: any) => {
    const u = decoded(url);
    seen.push({ url: u, headers: init?.headers });
    const r = route(u);
    if (r?.refused)
      return { ok: false, status: r.refused.status, json: async () => r.refused.body };
    return { ok: true, status: 200, json: async () => r };
  }) as any;
  return seen;
}

/** Restores the harness's fetch and drops the core token world() cached, so no later file sees it. */
export function unworld() {
  globalThis.fetch = harnessFetch;
  coreApi._resetForTests();
}

// The ticket content, in memory since Task 22: the only way a copied test seeds or reads it. The chat log's seed
// also sets its shared revision, the flag the shell reads.
export function seedFeed(which: "mine" | "all", data: unknown) {
  ticketFeed._setForTests(which, data);
}
export function seedChatLog(record: unknown) {
  chatState._setForTests(record);
  env.shared["bakery.chat.log.rev"] = record ? Date.now() : null;
}
export function seedDoc(doc: unknown) {
  ticketState._setDocsForTests(doc);
}
export const feedOf = (which: "mine" | "all") => ticketFeed.data(which);
export const chatLogOf = () => chatState.chatLog() ?? undefined; // no log reads undefined, as the legacy key did
export const docOf = () => ticketState._docsForTests();
