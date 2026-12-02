// Herdr-style harness: a mod's real source runs over stubbed `gpui-kit`, `gpui-base` and
// `herdr` modules (Bun's mock.module), so relative imports between mod files work as in
// Herdr. Elements record their children and every builder call; the `herdr` stub records
// each command, overlay, notification, exec and shared write in `env.calls`.
// Pattern from Herdr's scripts/picker.test.ts (v0.1.15), extended to ES-module imports.
import { mock } from "bun:test";
import { SERVER_TOOLS } from "./fixtures/bakers-tools";

export type Call = { fn: string; args: unknown[] };

// The legacy Bakery stub's tag for each kind (tests-bakery/stub/ui.mjs); other kinds keep their name.
const TAGS: Record<string, string> = {
  v_flex: "v",
  h_flex: "h",
  markdown: "md",
  Input: "input",
  Textarea: "ta",
  v_virtual_list: "vl",
  Scrollbar: "sb",
};
const isHandler = (name: string) => name.startsWith("on_") || name === "hover";
// Each element's handler calls in call order, for _h; beside the element so goldens stay as they are.
const handlerCalls = new WeakMap<object, [string, any[]][]>();

export class El {
  kind: string;
  arg: unknown;
  nodes: unknown[] = [];
  calls: Record<string, any[]> = {};
  all: Record<string, any[][]> = {};
  // The legacy stub's view of the element, for the Bakery tests (tests/fixtures/bakery.ts).
  get tag(): string {
    return TAGS[this.kind] ?? this.kind;
  }
  get kids(): unknown[] {
    return this.nodes;
  }
  /** Each non-handler call's last arguments (one argument unwrapped), over what the constructor took. */
  get _a(): Record<string, any> {
    const a: Record<string, any> =
      this.kind === "svg" || this.kind === "image"
        ? { path: this.arg }
        : this.kind === "markdown"
          ? { ...(this.arg as object) }
          : this.kind === "Input"
            ? { state: this.arg }
            : {};
    for (const [name, args] of Object.entries(this.calls))
      if (!isHandler(name) && name !== "track_scroll") a[name] = args.length <= 1 ? args[0] : args;
    return a;
  }
  /** The last handler of each on_* and hover; a right-button mouse down as on_mouse_down_right, each
   *  action also as on_action:<name>. */
  get _h(): Record<string, any> {
    const h: Record<string, any> = {};
    for (const [key, args] of handlerCalls.get(this) ?? []) {
      h[key === "on_mouse_down" && args[0] === "right" ? "on_mouse_down_right" : key] = args.at(-1);
      if (key === "on_action") h[`on_action:${args[0]}`] = args.at(-1);
    }
    return h;
  }
  get _args(): unknown {
    return this.kind === "v_virtual_list" ? this.arg : undefined;
  }
  get track(): unknown {
    return this.calls.track_scroll?.[0];
  }
  constructor(kind: string, arg?: unknown) {
    this.kind = kind;
    this.arg = arg;
    // biome-ignore lint/correctness/noConstructorReturn: the proxy is the element
    return new Proxy(this, {
      get: (target: any, key: string) => {
        if (key in target) return target[key];
        // Not a thenable: an async function can return an element.
        if (key === "then") return undefined;
        return (...args: any[]) => {
          const self = target.proxy;
          if (key === "child") target.nodes.push(args[0]);
          else if (key === "children") target.nodes.push(...args[0]);
          else if (key === "when") {
            if (args[0]) args[1](self);
          } else {
            // Mouse handlers differ by button: keep them apart. on_mouse_down_out has no button.
            const name =
              key.startsWith("on_mouse_") && typeof args[0] === "string"
                ? `${key}:${args[0]}`
                : key;
            target.calls[name] = args;
            target.all[name] = [...(target.all[name] ?? []), args];
            if (isHandler(key))
              handlerCalls.set(target, [...(handlerCalls.get(target) ?? []), [key, args]]);
          }
          return self;
        };
      },
    });
  }
}

function el(kind: string, arg?: unknown): any {
  const e: any = new El(kind, arg);
  e.proxy = e;
  return e;
}

export type Env = {
  calls: Call[];
  tasks: Promise<unknown>[];
  timers: { ms: number; fn: (cx: any) => void; every: boolean; owner: string }[];
  exec: (
    cmd: string,
    args: string[],
    opts?: unknown,
  ) => Promise<{ code: number; stdout: string; stderr: string }>;
  hc: (
    args: string[],
  ) =>
    | { code: number; stdout: string; stderr: string }
    | Promise<{ code: number; stdout: string; stderr: string }>;
  fetch: (url: string, opts?: any) => Promise<any>;
  spaces: any[];
  panes: any[];
  terminals: any[];
  machines: any[];
  focused: any;
  shared: Record<string, unknown>;
  props: any;
  layout: any;
  keys: any[];
  files: Record<string, string>;
  commands: string[];
  overlays: number;
  /** What openOverlay returns, when set; else overlay-N. */
  overlayId: string | null;
  agents: any[];
  appHome: string;
  home: string;
  window: any;
  settings: { zoom: number };
  places: Record<string, any>;
  readText: ((p: string) => any) | null;
  writeText: ((p: string, text: string, expected: string | null) => any) | null;
  themePrefix: string;
  log: Log;
};

/** What the legacy Bakery stub logged (tests-bakery/stub/herdr.mjs), kept by the herdr mock too. */
export type Log = {
  run: [string, unknown][];
  exec: [string, string[], unknown][];
  notify: unknown[];
  shared: [string, unknown][];
  overlays: any[];
  shown: { at: any; width: unknown; height: unknown }[];
  order: unknown[];
  writes: [string, string, string | null][];
  closed: unknown[];
};

export const env: Env = {} as Env;
// One object for the process: reset() gives its fields new arrays.
const log: Log = {
  run: [],
  exec: [],
  notify: [],
  shared: [],
  overlays: [],
  shown: [],
  order: [],
  writes: [],
  closed: [],
};
env.log = log;
// The nextCommand() calls waiting now; deliver() answers them.
const waiting: ((command: string) => void)[] = [];

// Set once the mocks below exist and main.js can load; reset() refills the registry from then on.
let refill: (() => void) | null = null;

// Herdr gives retained text state (InputState.new, TextareaState.new) to the mod copy whose host
// call is live when it is created, and releases it when that copy closes. `live` is that copy:
// "test" unless a test runs a call of a named copy with hostCall; nothing is released unless a
// test retires a copy.
const DEFAULT_COPY = "test";
let live = DEFAULT_COPY;
// Kept beside the states, not on them, so goldens that serialise a state stay as they are.
const retained = new Map<unknown, { owner: string; released: boolean }>();
// Herdr's task rules (gpui-kit TaskOptions.owner): a cx.spawn or cx.timer without `owner` belongs
// to the view whose call is running when it is made (in init, the view being set up), not to the
// view that was handed the cx; a retired copy's timers and tasks end with it. `copyOf` maps a
// mounted view to its copy, so `{ owner: view }` names that copy.
const copyOf = new WeakMap<object, string>();
const retired = new Set<string>();

/** The copy that owns a task or timer made now with these options. */
function taskOwner(opts?: { owner?: object | null }): string {
  if (opts?.owner === null) return DEFAULT_COPY;
  if (opts?.owner) return copyOf.get(opts.owner) ?? live;
  return live;
}

/** The copy that owns a text state, or undefined for anything that is not one. */
export function ownerOf(state: unknown): string | undefined {
  return retained.get(state)?.owner;
}

/** The copy whose host call is live now. */
export function liveCopy(): string {
  return live;
}

/** Runs `fn` as a call of `copy`, synchronously: what it creates belongs to `copy`. */
export function asCopy<T>(copy: string, fn: () => T): T {
  const prev = live;
  live = copy;
  try {
    return fn();
  } finally {
    live = prev;
  }
}

/** One host call of `copy`, as Herdr runs a click or key handler: `fn`, then its microtasks drain
 *  while the call is still live, so continuations that settle in them run as `copy` too. */
export async function hostCall(copy: string, fn: () => void) {
  const prev = live;
  live = copy;
  try {
    fn();
    await new Promise((r) => setTimeout(r, 0));
  } finally {
    live = prev;
  }
}

/** Models Herdr retiring a closed copy: every text state it owns is released, its pending timers
 *  are dropped, and its spawned tasks that have not started never run. */
export function retire(copy: string) {
  for (const s of retained.values()) if (s.owner === copy) s.released = true;
  retired.add(copy);
  env.timers = env.timers.filter((t) => t.owner !== copy);
}

export function reset() {
  refill?.();
  live = DEFAULT_COPY;
  retained.clear();
  retired.clear();
  waiting.length = 0;
  for (const k of Object.keys(log)) (log as any)[k] = [];
  Object.assign(env, {
    calls: [],
    tasks: [],
    timers: [],
    exec: async () => ({ code: 127, stdout: "", stderr: "bakers: not found" }),
    hc: () => ({ code: 0, stdout: "{}", stderr: "" }),
    fetch: async () => {
      throw new Error("no network in tests");
    },
    spaces: [],
    panes: [],
    terminals: [],
    machines: [],
    focused: null,
    shared: {},
    props: {},
    layout: { id: "root", children: [] },
    keys: [],
    files: {},
    commands: [],
    overlays: 0,
    overlayId: null,
    agents: [],
    appHome: "/home/dev/.config/herdr-app",
    home: "/home/dev",
    window: {
      platform: "macos",
      titlebar: "none",
      buttons: false,
      maximized: false,
      fullscreen: false,
      active: true,
    },
    settings: { zoom: 1 },
    places: {},
    readText: null,
    writeText: null,
    themePrefix: "",
  });
}
reset();

/** Herdr delivering a command to the mod: every nextCommand() waiting now gets it (each copy gets
 *  each key). */
export function deliver(command: string): void {
  for (const answer of waiting.splice(0)) answer(command);
}

/** Text areas made so far, and the scroll calls of every virtual list handle (never reset). */
export const made = { textarea: 0 };
export const scrolls: any[] = [];
/** The virtual list made last. */
export let lastList: any = null;

// A test fake's throw rejects, as from Herdr's async call; a returned promise passes through with no
// extra tick, and a plain value (the legacy stub's callers allowed one) is wrapped.
function settled(fn: () => unknown): Promise<any> {
  try {
    return Promise.resolve(fn());
  } catch (e) {
    return Promise.reject(e);
  }
}

const record =
  (fn: string, result?: (...args: any[]) => unknown) =>
  (...args: unknown[]) => {
    env.calls.push({ fn, args });
    return result ? result(...args) : null;
  };

export class InputStub {
  text: string;
  placeholder?: string;
  handlers: Record<string, (e: unknown, cx: unknown) => void> = {};
  focused = false;
  constructor(options: { value?: string; placeholder?: string } = {}) {
    this.text = options.value ?? "";
    this.placeholder = options.placeholder;
    // Owned by the copy whose call creates it; released when that copy retires.
    retained.set(this, { owner: live, released: false });
  }
  value() {
    return this.text;
  }
  set_value(v: string) {
    this.text = v;
  }
  on(name: string, handler: (e: unknown, cx: unknown) => void) {
    this.handlers[name] = handler;
    return true;
  }
  focus() {
    this.focused = true;
  }
  replace(x: string) {
    this.text += x;
  }
  get _h() {
    return this.handlers;
  }
  set_rows() {}
  set_auto_grow() {}
  set_soft_wrap() {}
  release() {
    return true;
  }
  /** Types text as a person would: sets the value and fires `change`. */
  type(v: string) {
    this.text = v;
    this.handlers.change?.({}, cx());
  }
  submit(e: unknown = {}) {
    this.handlers.submit?.(e, cx());
  }
}

/** Herdr's message for drawing a state whose copy retired. */
function rendered(state: unknown) {
  if (retained.get(state)?.released)
    throw new Error("this input state has been released and can no longer be rendered");
  return state;
}

class ViewBase {}

mock.module("gpui-kit", () => ({
  View: ViewBase,
  div: () => el("div"),
  svg: (path: string) => el("svg", path),
  image: (path: string) => el("image", path),
}));

mock.module("gpui-base", () => ({
  h_flex: () => el("h_flex"),
  v_flex: () => el("v_flex"),
  ScrollHandle: { new: () => ({ scroll_to_item() {} }) },
  InputState: { new: (o?: any) => new InputStub(o) },
  TextareaState: {
    new: (o?: any) => {
      made.textarea++;
      return new InputStub(o);
    },
  },
  Input: { new: (state: unknown) => el("Input", rendered(state)) },
  Textarea: { new: (state: unknown) => el("Textarea", rendered(state)) },
  TextView: { markdown: (id: string, text: string) => el("markdown", { id, text }) },
  Checkbox: (props?: unknown) => el("Checkbox", props),
  Scrollbar: { vertical: () => el("Scrollbar") },
  v_virtual_list: (id: string, n: number, sizes: unknown, key: unknown, render: unknown) => {
    lastList = el("v_virtual_list", { id, n, sizes, key, render });
    return lastList;
  },
  VirtualListScrollHandle: {
    new: () => ({
      scroll_to_item: (i: number, s?: unknown) => scrolls.push(["scroll_to_item", i, s]),
      scroll_to_bottom: () => scrolls.push(["bottom"]),
    }),
  },
}));

mock.module("herdr", () => ({
  run: record("run", (name: string, args: unknown) => {
    log.run.push([name, args]);
    return null;
  }),
  notify: record("notify", (n: unknown) => {
    log.notify.push(n);
    return "toast-1";
  }),
  // A window with a `key` opens where that key's window was (Herdr remembers it): log.shown has
  // where each one really is.
  openOverlay: record("openOverlay", (spec: any) => {
    log.overlays.push(spec);
    const at = spec?.key && env.places[spec.key] ? env.places[spec.key] : spec?.at;
    if (spec?.key) env.places[spec.key] = at;
    log.shown.push({ at, width: spec?.width, height: spec?.height });
    const n = ++env.overlays;
    return env.overlayId ?? `overlay-${n}`;
  }),
  closeOverlay: record("closeOverlay", (id: unknown) => {
    log.closed.push(id);
    return null;
  }),
  setShared: record("setShared", (k: string, v: unknown) => {
    env.shared[k] = v;
    log.shared.push([k, v]);
  }),
  setAgentOrder: record("setAgentOrder", (list: unknown[]) => {
    log.order = list;
    return null;
  }),
  hc: (args: string[]) => {
    env.calls.push({ fn: "hc", args: [args] });
    log.exec.push(["hc", args, undefined]);
    return settled(() => env.hc(args));
  },
  exec: (cmd: string, args: string[], opts?: unknown) => {
    env.calls.push({ fn: "exec", args: [cmd, args] });
    log.exec.push([cmd, args, opts]);
    // No exec at all (a legacy test's `fake.exec = null`): nothing runs, as the legacy stub answered.
    return settled(() =>
      env.exec ? env.exec(cmd, args, opts) : { code: 127, stdout: "", stderr: "no exec in tests" },
    );
  },
  writeTextFile: record("writeTextFile", (p: string, text: string, expected: string | null) => {
    log.writes.push([p, text, expected]);
    return settled(() => (env.writeText ? env.writeText(p, text, expected) : null));
  }),
  watchFolder: () => new Promise(() => {}),
  pickFolder: async () => null,
  playSound: () => null,
  agents: () => env.agents,
  appHome: () => env.appHome,
  shared: (k: string) => env.shared[k],
  props: () => env.props,
  spaces: () => env.spaces,
  panes: () => env.panes,
  terminals: () => env.terminals,
  machines: () => env.machines,
  focused: () => env.focused,
  layout: () => env.layout,
  keys: () => env.keys,
  theme: () => new Proxy({}, { get: (_t, k) => `${env.themePrefix}${String(k)}` }),
  settings: () => env.settings,
  window: () => env.window,
  home: () => env.home,
  readTextFile: async (path: string) =>
    env.readText ? env.readText(path) : (env.files[path] ?? null),
  nextCommand: () =>
    env.commands.length
      ? Promise.resolve(env.commands.shift())
      : new Promise<string>((answer) => waiting.push(answer)),
}));

// Herdr's fetch is a global; the stub records each request and answers from env.fetch.
(globalThis as any).fetch = (url: string, opts?: any) => {
  env.calls.push({ fn: "fetch", args: [url, opts?.method ?? "GET"] });
  return env.fetch(url, opts);
};

// The Bakery settings' defaults as the mod ships them. The test world turns Asks and the chat view on over them
// (reset() too), so every scene and flow recorded before they became experiments, off by default, draws as it did.
export const shippedDefaults: Record<string, string | boolean> = {};
const TEST_WORLD = { experimental_asks: true, experimental_chat: true };

// A test that imports a module directly still finds every registration: reset() empties the
// registry and registers again, as main.js does when Herdr loads a copy of the mod. It also empties
// the Bakery's ticket content in memory (the feed, the ticket documents, the chat's log), as a Herdr start does.
{
  const registry = await import("../mods/bakers/core/registry.js");
  const main = await import("../mods/bakers/main.js");
  const { DEFAULTS } = await import("../mods/bakers/shell/store.js");
  Object.assign(shippedDefaults, DEFAULTS);
  const world = () => Object.assign(DEFAULTS, shippedDefaults, TEST_WORLD);
  world();
  const memory = await Promise.all(
    ["ticket/bakery.js", "ticket/state.js", "chat/state.js"].map(
      (f) => import(`../mods/bakers/${f}`),
    ),
  );
  refill = () => {
    registry._resetForTests();
    main.registerAll();
    for (const m of memory) m._resetForTests();
    world();
  };
}

/** The requests sent with fetch, as decoded URLs. */
export function fetched(): string[] {
  return env.calls
    .filter((c) => c.fn === "fetch")
    .map((c) => decodeURIComponent(String(c.args[0]).replace(/\+/g, " ")));
}

/**
 * Models Herdr ending a closed copy's tasks: from the next closeOverlay on, requests never
 * answer. Call the returned function once the closed copy is gone, so other copies answer again.
 */
export function closingCopy(): () => void {
  const real = env.fetch;
  const from = env.calls.length;
  const closed = () => env.calls.slice(from).some((c) => c.fn === "closeOverlay");
  env.fetch = (url, opts) => (closed() ? new Promise(() => {}) : real(url, opts));
  return () => {
    env.fetch = real;
  };
}

/** Spy points for a test that records the order of effects; unset unless a test sets them. */
export const hooks: { notify?: () => void } = {};

/** A context stub of `owner` (the live copy by default): spawned tasks are kept so tests can await
 *  them with flush(). A task or timer belongs to `opts.owner`'s copy, else to the copy whose call
 *  is live when it is made (Herdr's rule); timer callbacks run as calls of that copy, and nothing
 *  of a retired copy runs. */
export function cx(owner: string = live): any {
  const c: any = {
    owner,
    notified: 0,
    stopped: false,
    notify() {
      c.notified++;
      hooks.notify?.();
    },
    stop_propagation() {
      c.stopped = true;
    },
    spawn(fn: (cx: any) => Promise<unknown>, opts?: { owner?: object | null }) {
      const o = taskOwner(opts);
      const p = Promise.resolve().then(() => (retired.has(o) ? undefined : fn(cx(o))));
      env.tasks.push(p);
      return p;
    },
    timer: {
      every(ms: number, fn: (cx: any) => void, opts?: { owner?: object | null }) {
        env.timers.push({ ms, fn, every: true, owner: taskOwner(opts) });
      },
      after(ms: number, fn: (cx: any) => void, opts?: { owner?: object | null }) {
        env.timers.push({ ms, fn, every: false, owner: taskOwner(opts) });
      },
    },
    focus_handle() {
      const h = {
        focused: false,
        focus() {
          h.focused = true;
        },
      };
      return h;
    },
    write_to_clipboard(text: string) {
      env.calls.push({ fn: "clipboard", args: [text] });
    },
  };
  return c;
}

/** Lets spawned tasks run: a number of macrotask turns (a command loop never settles). A
 *  cx.timer.after(0) callback runs in the next turn, as Herdr's executor runs it; longer timers
 *  wait for fireTimers. */
export async function flush(turns = 40) {
  for (let i = 0; i < turns; i++) {
    await new Promise((r) => setTimeout(r, 0));
    const due = env.timers.filter((t) => !t.every && t.ms <= 0);
    if (due.length) env.timers = env.timers.filter((t) => !due.includes(t));
    for (const t of due) if (!retired.has(t.owner)) asCopy(t.owner, () => t.fn(cx(t.owner)));
  }
  env.tasks.length = 0;
}

/** Runs timers registered with cx.timer.after (and once each `every`), each as its owner's call;
 *  a retired copy's timers never run. */
export function fireTimers(ms = Number.POSITIVE_INFINITY) {
  const due = env.timers.filter((t) => t.ms <= ms);
  env.timers = env.timers.filter((t) => t.every || t.ms > ms);
  for (const t of due) if (!retired.has(t.owner)) asCopy(t.owner, () => t.fn(cx(t.owner)));
}

/** Imports a mod file by its path under mods/. */
export async function load(path: string): Promise<any> {
  return (await import(new URL(`../mods/${path}`, import.meta.url).href)).default;
}

/** Makes a view the way Herdr does: constructor, then init(props, cx), in a call of the live copy,
 *  which owns the view. */
export function mount(View: any, props: any = env.props): any {
  env.props = props;
  const view = new View(props);
  copyOf.set(view, live);
  view.init?.(props, cx());
  return view;
}

const isEl = (n: unknown): n is any => typeof n === "object" && n !== null && "nodes" in n;

export function walk(root: any, visit: (n: any) => void) {
  if (!isEl(root)) return;
  visit(root);
  for (const n of root.nodes) walk(n, visit);
}

export function find(root: any, id: string): any {
  let hit: any;
  walk(root, (n) => {
    if (!hit && n.calls.id?.[0] === id) hit = n;
  });
  return hit;
}

/** Every text child, in order. */
export function texts(root: any): string[] {
  const out: string[] = [];
  const go = (n: unknown) => {
    if (typeof n === "string") out.push(n);
    else if (isEl(n)) n.nodes.forEach(go);
  };
  go(root);
  return out;
}

/** The innermost element with a text child equal to `text`. */
export function findText(root: any, text: string): any {
  let hit: any;
  walk(root, (n) => {
    if (n.nodes.includes(text)) hit = n;
  });
  return hit;
}

/** The nearest element (self or ancestor of the text) with a handler named `handler`. */
export function closest(root: any, text: string, handler = "on_click"): any {
  let hit: any;
  const go = (n: any, chain: any[]) => {
    if (!isEl(n)) return;
    const path = [...chain, n];
    if (n.nodes.includes(text)) {
      for (let i = path.length - 1; i >= 0 && !hit; i--) if (path[i].calls[handler]) hit = path[i];
    }
    n.nodes.forEach((c: any) => {
      go(c, path);
    });
  };
  go(root, []);
  return hit;
}

export function click(node: any, event: any = {}) {
  if (!node?.calls?.on_click) throw new Error("no on_click on node");
  const c = cx();
  node.calls.on_click[0]({ click_count: 1, modifiers: {}, ...event }, c);
  return c;
}

/** A key press on the node's on_key_down, e.g. key(root, "cmd-enter"). */
export function key(node: any, keystroke: string) {
  const parts = keystroke.split("-");
  const k = parts.pop() as string;
  const modifiers = {
    platform: parts.includes("cmd"),
    control: parts.includes("ctrl"),
    alt: parts.includes("alt"),
    shift: parts.includes("shift"),
    function: false,
  };
  const c = cx();
  node.calls.on_key_down[0](
    { key: k, keystroke, key_char: k.length === 1 ? k : undefined, modifiers },
    c,
  );
  return c;
}

/** The commands sent with run(), as [name, args] pairs. */
export function runs(): unknown[][] {
  return env.calls.filter((c) => c.fn === "run").map((c) => c.args);
}

/** The bakers tools called through exec, as [tool, args] pairs. */
export function tools(): [string, any][] {
  return env.calls
    .filter(
      (c) => c.fn === "exec" && c.args[0] === "bakers" && (c.args[1] as string[])[0] === "tools",
    )
    .map((c) => {
      const argv = c.args[1] as string[];
      return [argv[1], JSON.parse(argv[3])];
    });
}

export const TOKEN = {
  base_url: "https://bakers.test",
  token: "t0k3n",
  token_type: "Bearer",
  expires_at: "2099-01-01T00:00:00Z",
};

type Reply = unknown | Error | ((args: any) => unknown);

/**
 * Answers `bakers tools <tool> --data <json>` as the CLI does: ["message", "<json>"]. A reply for a
 * tool the server does not define throws, so a mock cannot hide a wrong tool name.
 */
export function cli(replies: Record<string, Reply>) {
  for (const tool of Object.keys(replies))
    if (!SERVER_TOOLS.includes(tool.replace(/^tool_api__/, "")))
      throw new Error(`cli(): ${tool} is not a bakers server tool`);
  env.exec = async (_cmd, argv) => {
    if (argv[0] === "auth" && argv[1] === "token")
      return { code: 0, stdout: JSON.stringify(TOKEN), stderr: "" };
    const tool = argv[1];
    if (!(tool in replies))
      return {
        code: 4,
        stdout: "",
        stderr: JSON.stringify({
          error: { code: "E_VALIDATION", message: `unknown tool '${tool}'` },
        }),
      };
    let r = replies[tool];
    if (typeof r === "function") r = (r as (a: any) => unknown)(JSON.parse(argv[3]));
    if (r instanceof Error)
      return {
        code: 1,
        stdout: "",
        stderr: JSON.stringify({ error: { code: "E_TOOL", message: r.message } }),
      };
    return { code: 0, stdout: JSON.stringify(["Done.", JSON.stringify(r)]), stderr: "" };
  };
}
