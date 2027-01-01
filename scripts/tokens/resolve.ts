// Reads the Designbook's token file: follows its references and gives plain values per mode.
// Only the paths asked for are resolved, so a token that only a browser understands is an error
// where somebody names it, and no matter elsewhere.
import { createHash } from "node:crypto";

export type Mode = "light" | "dark";
export type Value = string | number | { [key: string]: Value };

type Node = Record<string, unknown>;
const isNode = (v: unknown): v is Node => typeof v === "object" && v !== null;

/** Git's hash of a file with these bytes. */
export function blobHash(bytes: Uint8Array): string {
  return createHash("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex");
}

/** The token at a path, or undefined; a token is a node with `$value`. */
function find(root: unknown, path: string): unknown {
  let node = root;
  for (const key of path.split(".")) node = isNode(node) ? node[key] : undefined;
  return isNode(node) ? node.$value : undefined;
}

/**
 * The values of `copy` in `mode`, by path. Dark reads `themes.dark` first, then the base, and so
 * does every reference on the way. `4px` becomes 4.
 */
export function resolver(copy: unknown, mode: Mode): (path: string) => Value {
  const themes = isNode(copy) && isNode(copy.themes) ? copy.themes : {};
  const roots = mode === "dark" ? [themes.dark, copy] : [copy];

  const token = (path: string, on: string[]): Value => {
    if (on.includes(path)) throw new Error(`a circle of references: ${[...on, path].join(" → ")}`);
    const found = roots.map((root) => find(root, path)).find((v) => v !== undefined);
    if (found === undefined) {
      const from = on.length ? ` (from ${on.join(" → ")})` : "";
      throw new Error(`no token ${path}${from}`);
    }
    return plain(found, [...on, path]);
  };

  const plain = (value: unknown, on: string[]): Value => {
    if (typeof value === "number") return value;
    if (isNode(value))
      return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, plain(v, on)]));
    const text = String(value);
    const reference = text.match(/^\{(.+)\}$/);
    if (reference) return token(reference[1], on);
    if (/\b(calc|var)\(/.test(text)) throw new Error(`${on[0]}: only a browser reads ${text}`);
    const px = text.match(/^(-?[\d.]+)px$/);
    return px ? Number(px[1]) : text;
  };

  return (path) => token(path, []);
}
