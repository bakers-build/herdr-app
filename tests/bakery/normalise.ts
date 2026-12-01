// What the legacy Bakery and its bakers port must agree on: a drawn tree with its virtual lists' rows drawn
// (expand), the names that only move (normalise), and the calls a flow makes (effects).
import { BAKERY_ROUTES } from "../../scripts/layout.js";
import { serialise } from "../golden";
import { type Call, El } from "../harness";

// The builders whose callback only declares styles (gpui-kit.d.ts): drawn as the styles they declare.
const STYLES = [
  "hover",
  "active",
  "focus",
  "range_style",
  "cell_style",
  "cell_active_style",
  "caret_style",
];

/** The styles a declaring callback sets: its calls on a detached element. */
function declared(declare: (s: any) => unknown): unknown {
  const s: any = new El("style");
  s.proxy = s;
  declare(s);
  return { style: s.all };
}

/** A copy of the tree in which every virtual list holds the rows it draws and every style callback the styles
 *  it declares, while the callbacks exist. Event handlers stay functions. */
export function expand(tree: El): El {
  if (!(tree instanceof El)) return tree;
  const copy: any = new El(tree.kind, tree.arg);
  copy.calls = tree.calls;
  copy.all = Object.fromEntries(
    Object.entries(tree.all).map(([name, calls]) => [
      name,
      STYLES.includes(name)
        ? calls.map((args) => args.map((a) => (typeof a === "function" ? declared(a) : a)))
        : calls,
    ]),
  );
  const a: any = tree.arg;
  if (tree.kind === "v_virtual_list" && typeof a?.render === "function") {
    const keys = Array.from({ length: a.n }, (_, i) => a.key(i));
    copy.arg = { id: a.id, n: a.n, sizes: a.sizes, keys };
    copy.nodes = (a.render({ start: 0, end: a.n }) ?? []).map(expand);
  } else copy.nodes = tree.nodes.map((n) => (n instanceof El ? expand(n) : n));
  return copy;
}

const ICONS: [string, string][] = [
  ["mods/bakery/icons/", "mods/bakers/ui/icons/flockbook/"],
  ["mods/bakers-ask/icons/", "mods/bakers/ask/icons/"],
];
const LEGACY_MODS = ["bakery", "bakers-ask", "bakers-switcher"];
// A menu item's `act` and its action id in the bakers mod (Task 10).
const ACTIONS: Record<string, string> = {
  terminal: "chat.terminal",
  panes: "shell.panes",
  chat: "shell.chat",
  "open-agent": "shell.open-agent",
  "open-tab": "shell.open-tab",
  "remove-helper": "shell.remove-helper",
  settings: "shell.settings",
  "agent-cmd": "chat.agent-cmd",
  copy: "copy",
};
const SWITCHER = { overlay: "ticket.switcher" };

/** The switcher opening: the legacy `mod.open`, or the bakers route's overlay (its kind and size aside). */
const opensSwitcher = (c: any) =>
  (c.fn === "run" && c.args?.[0] === "mod.open" && c.args?.[1]?.name === "bakers-switcher") ||
  (c.fn === "openOverlay" &&
    c.args?.[0]?.mod === "bakers" &&
    c.args?.[0]?.props?.view === "ticket.switcher");

/** Rewrites what only moved: icon paths, legacy mod views to routes, menu actions, the CLI's tool names. */
export function normalise(value: unknown): unknown {
  if (typeof value === "string") {
    for (const [from, to] of ICONS) if (value.includes(from)) return value.split(from).join(to);
    return value;
  }
  if (Array.isArray(value)) return value.map(normalise);
  if (typeof value !== "object" || value === null) return value;
  const v: any = value;
  if (typeof v.fn === "string" && Array.isArray(v.args)) {
    if (opensSwitcher(v)) return SWITCHER;
    const [cmd, argv] = v.args;
    if (v.fn === "exec" && cmd === "bakers" && argv?.[0] === "tools")
      return {
        fn: "exec",
        args: [
          cmd,
          [argv[0], String(argv[1]).replace(/^tool_api__bakers_/, "bakers_"), ...argv.slice(2)],
        ],
      };
  }
  const out: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(v)) out[k] = normalise(x);
  if (LEGACY_MODS.includes(v.mod) && v.props && typeof v.props === "object") {
    out.mod = "bakers";
    out.props = { ...(out.props as object), view: BAKERY_ROUTES[`${v.mod}:${v.props.view ?? ""}`] };
  }
  if (typeof v.label === "string" && typeof v.act === "string") out.act = ACTIONS[v.act] ?? v.act;
  return out;
}

/** The tree as a person sees it, rows included, with only-moved names rewritten. */
export function snapshot(tree: El): unknown {
  return normalise(serialise(expand(tree)));
}

const EFFECTS = ["run", "setShared", "openOverlay", "closeOverlay", "notify"];
const quiet = (key: unknown) =>
  key === "bakery.command" || /\.at$/.test(String(key)) || /\.loading\./.test(String(key));
// What reaches an agent: the helper's writes, and keys or text sent to its terminal.
const HELPER_WRITES = ["send", "approve", "answer"];
const toAgent = (c: Call) => {
  if (c.fn === "hc") return ["keys", "send"].includes((c.args[0] as string[])[0]);
  const [cmd, argv] = c.args as [string, string[]];
  return (
    c.fn === "exec" &&
    String(cmd).endsWith("/flockbook/bin/flockbook-modfeed") &&
    HELPER_WRITES.includes(argv?.[0])
  );
};

/** The calls a flow made that a person, an agent or another copy sees: commands, shared writes, overlays,
 *  toasts, bakers writes, what reaches an agent; the key-repeat guard and timestamps aside. */
export function effects(calls: Call[]): unknown[] {
  return calls
    .filter(
      (c) =>
        (EFFECTS.includes(c.fn) && !(c.fn === "setShared" && quiet(c.args[0]))) ||
        (c.fn === "exec" && c.args[0] === "bakers" && (c.args[1] as string[])?.[0] === "tools") ||
        toAgent(c),
    )
    .map((c) =>
      normalise(
        serialise(
          // The Resources window's run id is new in every process (resources.js RUN).
          (c.fn === "setShared" && c.args[0] === "bakery.res.run"
            ? { ...c, args: [c.args[0], "<run>"] }
            : c) as any,
        ),
      ),
    );
}
