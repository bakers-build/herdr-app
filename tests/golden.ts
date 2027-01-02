// The serialiser of the golden render snapshots: an element tree as plain, ordered data.
import { El, el } from "./harness";

/**
 * An element as `{ kind, arg, calls, nodes }`: every builder call per name (in call order) with its arguments, children in
 * order. Functions become "[fn]", object keys are sorted, text nodes stay strings.
 */
export function serialise(root: El): unknown {
  return plain(root, new WeakSet());
}

function plain(value: unknown, seen: WeakSet<object>): unknown {
  if (typeof value === "function") return "[fn]";
  if (typeof value !== "object" || value === null) return value;
  if (seen.has(value)) return "[circular]";
  seen.add(value);
  let out: unknown;
  if (value instanceof El) {
    out = {
      arg: plain(value.arg, seen),
      calls: plain(value.all, seen),
      kind: value.kind,
      nodes: value.nodes.map((n) => plain(n, seen)),
    };
  } else if (Array.isArray(value)) {
    out = value.map((v) => plain(v, seen));
  } else {
    out = Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((k) => [k, plain((value as Record<string, unknown>)[k], seen)]),
    );
  }
  seen.delete(value);
  return out;
}

/** What an argument looks like in a line of serialiseAll. */
function shown(value: unknown): string {
  return value instanceof El
    ? `<${lines(value, "").join(" ")}>`
    : JSON.stringify(plain(value, new WeakSet()));
}

/** What a hover draws: the calls its function makes on a fresh element. */
function hovered(draw: (el: unknown) => unknown): string {
  const fresh = el("div");
  draw(fresh);
  return `hover{${calls(fresh)}}`;
}

const calls = (el: El): string =>
  Object.keys(el.all)
    .sort()
    .flatMap((name) =>
      el.all[name].map((args) =>
        name === "hover" ? hovered(args[0]) : `${name}(${args.map(shown).join(", ")})`,
      ),
    )
    .join(" ");

function lines(node: unknown, indent: string): string[] {
  if (!(node instanceof El)) return [`${indent}${shown(node)}`];
  const arg = node.arg === undefined ? "" : `[${shown(node.arg)}]`;
  return [
    `${indent}${node.kind}${arg} ${calls(node)}`.trimEnd(),
    ...node.nodes.flatMap((n) => lines(n, `${indent}  `)),
  ];
}

/**
 * An element tree as text, one line per element with every builder call, its children indented below. Unlike
 * serialise it runs what `hover` was given and writes the calls it made: no picture shows them. Local dates and
 * times become "<time>".
 */
export function serialiseAll(root: unknown): string {
  const list = Array.isArray(root) ? root : [root];
  const text = list.flatMap((n) => lines(n, "")).join("\n");
  return text.replace(/\d{4}-\d\d-\d\d \d\d:\d\d/g, "<time>");
}
