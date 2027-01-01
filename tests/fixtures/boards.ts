// The boards of design/redesign as the tests read them: the words a board shows, in its order, and
// those a view draws, so that one can be held against the other.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isEl } from "../harness";

const DIR = join(import.meta.dir, "../../design/redesign/html");

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', nbsp: " " };
const plain = (s: string) =>
  s
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)))
    .replace(/&(\w+);/g, (m, n) => ENTITIES[n] ?? m)
    .replace(/\s+/g, " ")
    .trim();

/** The words of a board in its order; a field stands with its value, else its placeholder.
 *  @param name without the mode, e.g. "dialog-edit" */
export function boardText(name: string): string[] {
  const page = readFileSync(join(DIR, `Light-${name}.dc.html`), "utf8");
  const body = page.slice(page.indexOf("</helmet>") + 9, page.indexOf("</x-dc>"));
  const out: string[] = [];
  for (const [, tag, text] of body.matchAll(/<([^>]*)>([^<]*)/g)) {
    if (/^(input|textarea)\b/.test(tag)) {
      const of = (a: string) => new RegExp(` ${a}="([^"]*)"`).exec(tag)?.[1];
      out.push(plain(of("value") || of("placeholder") || ""));
    }
    out.push(plain(text));
  }
  return out.filter(Boolean);
}

/** The words a view draws, the same way. */
export function drawnText(root: unknown): string[] {
  const out: string[] = [];
  const go = (n: any) => {
    if (typeof n === "string") out.push(n);
    if (!isEl(n)) return;
    if (n.kind === "Input" || n.kind === "Textarea") out.push(n.arg.text || n.arg.placeholder);
    n.nodes.forEach(go);
  };
  go(root);
  return out.filter(Boolean);
}
